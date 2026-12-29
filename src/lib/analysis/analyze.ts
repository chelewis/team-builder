import type OpenAI from 'openai';
import { AiError, modelName, structuredCall, type ModelClient, type Usage } from '../ai/structured';
import type { AnalysisInput } from '../types';
import { filterEvidence, matchRoles } from './evidence';
import { inputHash } from './hash';
import { buildPrompt, PROMPT_VERSION } from './prompt';
import { AnalysisSchema, type Analysis, type Evidence } from './schema';

export { openaiClient, type ModelClient } from '../ai/structured';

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

type Options = { client: ModelClient; model?: string; effort?: OpenAI.ReasoningEffort };

export async function analyzeTeam(input: AnalysisInput, options: Options): Promise<AnalysisRecord> {
  const count = input.members.length;
  if (count < 2 || count > 6) throw new AiError('bad_input', 'A team needs 2 to 6 members.');
  if (new Set(input.members.map((m) => m.name.trim().toLowerCase())).size !== count)
    throw new AiError('bad_input', 'Two members have the same name.');

  const { system, user } = buildPrompt(input);
  const { value, usage, servedModel, attempts } = await structuredCall({
    client: options.client,
    model: options.model ?? modelName(),
    effort: options.effort ?? (process.env.OPENAI_EFFORT as Options['effort']) ?? 'medium',
    system,
    user,
    schema: AnalysisSchema,
    schemaName: 'analysis',
    accept: (reply) => {
      const roles = matchRoles(reply.roles, input);
      return roles && filterEvidence({ ...reply, roles }, input);
    },
    messages: {
      refused: 'This team couldn’t be analyzed. Try changing it.',
      invalid: 'The analysis didn’t come back properly. Try again.',
    },
  });

  return {
    result: value.analysis,
    inputSnapshot: structuredClone(input),
    inputHash: inputHash(input),
    model: servedModel,
    promptVersion: PROMPT_VERSION,
    removedCitations: value.removed,
    attempts,
    usage,
  };
}
