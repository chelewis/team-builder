/** One structured call to the model: parse, check, retry once, and say plainly what went wrong. */
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type * as z from 'zod/v4';

export type Usage = { inputTokens: number; outputTokens: number };

export class AiError extends Error {
  constructor(
    readonly code: 'bad_input' | 'refused' | 'invalid_response' | 'unavailable',
    message: string,
    readonly detail?: string,
    /** Tokens used before giving up, which are still paid for. */
    readonly usage: Usage = { inputTokens: 0, outputTokens: 0 },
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

export const DEFAULT_MODEL = 'gpt-6.2-sol';
export const MAX_OUTPUT_TOKENS = 8000;
export const MAX_ATTEMPTS = 2;

export const modelName = () => process.env.OPENAI_MODEL || DEFAULT_MODEL;

type Request<S extends z.ZodType, T> = {
  client: ModelClient;
  model: string;
  effort: OpenAI.ReasoningEffort;
  system: string;
  user: string;
  schema: S;
  schemaName: string;
  /** A further check the schema can't express. Null means the reply won't do. */
  accept: (reply: z.infer<S>) => T | null;
  messages: { refused: string; invalid: string };
};

export async function structuredCall<S extends z.ZodType, T>(request: Request<S, T>) {
  const format = zodTextFormat(request.schema, request.schemaName);
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let problem = '';

  // One retry when the reply doesn't match. API errors are left to the SDK's own retries.
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const response = await request.client
      .create({
        model: request.model,
        instructions: request.system,
        input: request.user,
        reasoning: { effort: request.effort },
        text: { format },
        max_output_tokens: MAX_OUTPUT_TOKENS,
        // Don't keep a copy of the request with the provider.
        store: false,
      })
      .catch((e: unknown) => {
        const status = (e as { status?: number }).status;
        // A status means the provider answered and did no work. Without one, it may have.
        throw new AiError(
          'unavailable',
          status === 429
            ? 'The AI service is busy. Wait a minute, then try again.'
            : 'The AI service couldn’t be reached. Try again shortly.',
          status ? `status ${status}` : 'no response',
          usage,
        );
      });
    usage.inputTokens += response.usage?.input_tokens ?? 0;
    usage.outputTokens += response.usage?.output_tokens ?? 0;

    const content = response.output.flatMap((o) => (o.type === 'message' ? o.content : []));
    const filtered = response.incomplete_details?.reason === 'content_filter';
    if (filtered || content.some((c) => c.type === 'refusal'))
      throw new AiError('refused', request.messages.refused, undefined, usage);
    if (response.status !== 'completed') {
      problem = `stopped early: ${response.incomplete_details?.reason ?? response.status}`;
      continue;
    }

    let json: unknown;
    try {
      json = JSON.parse(content.flatMap((c) => (c.type === 'output_text' ? [c.text] : [])).join(''));
    } catch {
      problem = 'reply was not JSON';
      continue;
    }
    const parsed = request.schema.safeParse(json);
    if (!parsed.success) {
      problem = parsed.error.message;
      continue;
    }
    const value = request.accept(parsed.data);
    if (value === null) {
      problem = 'reply failed the final check';
      continue;
    }
    // The model that actually answered, which can be a dated version of the one asked for.
    return { value, usage, servedModel: response.model, attempts: attempt };
  }
  throw new AiError('invalid_response', request.messages.invalid, problem, usage);
}
