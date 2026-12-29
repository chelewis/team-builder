import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type { AnalysisInput } from '../types';
import { filterEvidence, matchRoles } from './evidence';
import { inputHash } from './hash';
import { buildPrompt, PROMPT_VERSION } from './prompt';
import { AnalysisSchema, type Analysis, type Evidence } from './schema';

export type Usage = { inputTokens: number; outputTokens: number };

export type AnalysisRecord = {
  result: Analysis;
  inputSnapshot: AnalysisInput;
  inputHash: string;
  model: string;
  promptVersion: string;
  removedCitations: Evidence[];
  attempts: number;
  usage: Usage;
};

export class AnalysisError extends Error {
  constructor(
    readonly code: 'bad_input' | 'refused' | 'invalid_response',
    message: string,
    readonly detail?: string,
  ) {
    super(message);
  }
}

/** The one SDK call used, so tests can stand in for it. */
export type ModelClient = {
  create(body: OpenAI.Responses.ResponseCreateParamsNonStreaming): Promise<OpenAI.Responses.Response>;
};

export function openaiClient(client = new OpenAI()): ModelClient {
  return { create: (body) => client.responses.create(body) };
}

type Options = { client: ModelClient; model?: string; effort?: OpenAI.ReasoningEffort };

export async function analyzeTeam(input: AnalysisInput, options: Options): Promise<AnalysisRecord> {
  const count = input.members.length;
  if (count < 2 || count > 6) throw new AnalysisError('bad_input', 'A team needs 2 to 6 members.');
  if (new Set(input.members.map((m) => m.name.trim().toLowerCase())).size !== count)
    throw new AnalysisError('bad_input', 'Two members have the same name.');

  const model = options.model ?? process.env.OPENAI_MODEL ?? 'gpt-6.2-sol';
  const effort = options.effort ?? (process.env.OPENAI_EFFORT as Options['effort']) ?? 'medium';
  const { system, user } = buildPrompt(input);
  const format = zodTextFormat(AnalysisSchema, 'analysis');
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let problem = '';

  // One retry when the reply doesn't match. API errors are left to the SDK's own retries.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await options.client.create({
      model,
      instructions: system,
      input: user,
      reasoning: { effort },
      text: { format },
      max_output_tokens: 16000,
      // Don't keep a copy of the request with the provider.
      store: false,
    });
    usage.inputTokens += response.usage?.input_tokens ?? 0;
    usage.outputTokens += response.usage?.output_tokens ?? 0;

    const content = response.output.flatMap((o) => (o.type === 'message' ? o.content : []));
    const filtered = response.incomplete_details?.reason === 'content_filter';
    if (filtered || content.some((c) => c.type === 'refusal'))
      throw new AnalysisError('refused', 'This team couldn’t be analyzed. Try changing it.');
    if (response.status !== 'completed') {
      problem = `stopped early: ${response.incomplete_details?.reason ?? response.status}`;
      continue;
    }

    const reply = content.flatMap((c) => (c.type === 'output_text' ? [c.text] : [])).join('');
    let json: unknown;
    try {
      json = JSON.parse(reply);
    } catch {
      problem = 'reply was not JSON';
      continue;
    }
    const parsed = AnalysisSchema.safeParse(json);
    if (!parsed.success) {
      problem = parsed.error.message;
      continue;
    }
    const roles = matchRoles(parsed.data.roles, input);
    if (!roles) {
      problem = 'roles did not cover every member';
      continue;
    }

    const { analysis, removed } = filterEvidence({ ...parsed.data, roles }, input);
    return {
      result: analysis,
      inputSnapshot: structuredClone(input),
      inputHash: inputHash(input),
      // The model that actually answered, which can be a dated version of the one asked for.
      model: response.model,
      promptVersion: PROMPT_VERSION,
      removedCitations: removed,
      attempts: attempt,
      usage,
    };
  }
  throw new AnalysisError('invalid_response', 'The analysis didn’t come back properly. Try again.', problem);
}
