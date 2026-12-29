import type { Db } from '../db/client';
import type { ModelClient } from '../lib/ai/structured';
import { buildResumePrompt } from '../lib/resume/prompt';
import { readResume } from '../lib/resume/read';
import { listEntities } from './entities';
import { paidCall, worstCase } from './paid';
import type { Caller } from './quota';

/** The text is used for this one call and then forgotten. */
export async function importResume(db: Db, caller: Caller, text: string, client: () => ModelClient) {
  const names = (await listEntities(db, caller.userId)).flatMap((e) => e.attributes.map((a) => a.key));
  const knownNames = [...new Set(names)].slice(0, 100);
  const modelClient = client();
  const { result } = await paidCall(db, caller, 'resume', worstCase(buildResumePrompt(text, knownNames)), () =>
    readResume(text, { client: modelClient, knownNames }),
  );
  return result;
}
