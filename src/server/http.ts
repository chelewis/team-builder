import { cookies } from 'next/headers';
import * as z from 'zod';
import { db, type Db } from '../db/client';
import { ImportError } from '../lib/import-export';
import { LIMITS } from '../lib/limits';
import { AppError, notFound } from './errors';
import { findUser } from './sessions';

export const SESSION_COOKIE = 'tb_session';

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Turns known errors into plain messages. Anything else is logged without request data. */
export async function handle(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.message }, e.status);
    if (e instanceof ImportError) return json({ error: e.message }, 400);
    console.error('Request failed:', e instanceof Error ? e.name : typeof e);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
}

/** Refuses writes sent from another website. */
export function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || (origin && new URL(origin).host !== host))
    throw new AppError(403, 'That request came from another site.');
}

type Ctx = { db: Db; userId: string };

/** For routes that change data: same-origin, with a valid session. */
export function write(request: Request, work: (ctx: Ctx) => Promise<unknown>) {
  return handle(async () => {
    assertSameOrigin(request);
    const userId = await findUser(db(), (await cookies()).get(SESSION_COOKIE)?.value);
    if (!userId) throw new AppError(401, 'Your session has ended. Reload the page.');
    return json((await work({ db: db(), userId })) ?? { ok: true });
  });
}

export async function body<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    throw new AppError(415, 'Send JSON.');
  const text = await request.text();
  if (text.length > LIMITS.importChars * 2) throw new AppError(413, 'That’s too large.');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AppError(400, 'Send JSON.');
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new AppError(400, parsed.error.issues[0]!.message);
  return parsed.data;
}

/** A malformed id is answered like an unknown one. */
export function uuid(value: string): string {
  if (!z.uuid().safeParse(value).success) throw notFound();
  return value;
}
