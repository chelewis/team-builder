/** Every paid AI call goes through here, so the limits and the books can't be skipped. */
import { AiError, MAX_ATTEMPTS, MAX_OUTPUT_TOKENS, type Usage } from '../lib/ai/structured';
import type { Db } from '../db/client';
import { aiConfig } from './config';
import { AppError } from './errors';
import { reserve, settle, type Caller, type Kind } from './quota';

export const cost = (u: Usage) => {
  const { inputPrice, outputPrice } = aiConfig();
  return (u.inputTokens * inputPrice + u.outputTokens * outputPrice) / 1_000_000;
};

/** The most a call could cost, erring high: every attempt using every output token. */
export function worstCase(prompt: { system: string; user: string }) {
  const inputTokens = Math.ceil((prompt.system.length + prompt.user.length) / 2) + 1000;
  return cost({ inputTokens, outputTokens: MAX_OUTPUT_TOKENS }) * MAX_ATTEMPTS;
}

const STATUS = { bad_input: 422, refused: 422, invalid_response: 502, unavailable: 502 } as const;

export async function paidCall<T extends { usage: Usage }>(
  db: Db,
  caller: Caller,
  kind: Kind,
  worstCaseUsd: number,
  call: () => Promise<T>,
): Promise<T> {
  const id = await reserve(db, caller, kind, worstCaseUsd);
  let result: T;
  try {
    result = await call();
  } catch (e) {
    if (!(e instanceof AiError)) {
      // Unexpected: keep the booked cost, as the call may have been billed.
      await settle(db, id, { costUsd: worstCaseUsd, counted: true });
      throw e;
    }
    const used = cost(e.usage);
    await settle(db, id, {
      costUsd: e.detail === 'no response' ? worstCaseUsd : used,
      // Someone isn't charged one of their turns for the provider being down.
      counted: used > 0,
    });
    // Only the code is logged: details could repeat what the user sent.
    if (e.code !== 'refused' && e.code !== 'bad_input') console.error('AI call failed:', kind, e.code);
    throw new AppError(STATUS[e.code], e.message);
  }
  await settle(db, id, { costUsd: cost(result.usage), counted: true });
  return result;
}
