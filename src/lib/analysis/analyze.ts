import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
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
  create(body: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Anthropic.Beta.BetaMessage>;
};

export function anthropicClient(client = new Anthropic()): ModelClient {
  return { create: (body) => client.beta.messages.create(body) };
}

type Options = { client: ModelClient; model?: string; effort?: 'low' | 'medium' | 'high' };

export async function analyzeTeam(input: AnalysisInput, options: Options): Promise<AnalysisRecord> {
  const count = input.members.length;
  if (count < 2 || count > 6) throw new AnalysisError('bad_input', 'A team needs 2 to 6 members.');
  if (new Set(input.members.map((m) => m.name.trim().toLowerCase())).size !== count)
    throw new AnalysisError('bad_input', 'Two members have the same name.');

  const model = options.model ?? process.env.CLAUDE_MODEL ?? 'claude-opus-5-6';
  const effort = options.effort ?? (process.env.CLAUDE_EFFORT as Options['effort']) ?? 'medium';
  const { system, user } = buildPrompt(input);
  const format = betaZodOutputFormat(AnalysisSchema);
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let problem = '';

  // One retry when the reply doesn't match. API errors are left to the SDK's own retries.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await options.client.create({
      model,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort, format },
      // A declined request is re-run on another model inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    usage.inputTokens += response.usage.input_tokens;
    usage.outputTokens += response.usage.output_tokens;

    if (response.stop_reason === 'refusal')
      throw new AnalysisError('refused', 'This team couldn’t be analyzed. Try changing it.');
    if (response.stop_reason !== 'end_turn') {
      problem = `stopped early: ${response.stop_reason}`;
      continue;
    }

    const reply = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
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
      // The model that actually answered, which differs after a fallback.
      model: response.model,
      promptVersion: PROMPT_VERSION,
      removedCitations: removed,
      attempts: attempt,
      usage,
    };
  }
  throw new AnalysisError('invalid_response', 'The analysis didn’t come back properly. Try again.', problem);
}
