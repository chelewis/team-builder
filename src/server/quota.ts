/** Daily limits and the spending cap. Days are UTC. */
import { createHmac } from 'node:crypto';
import { and, eq, gt, gte, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client';
import { aiCalls } from '../db/schema';
import { aiConfig } from './config';
import { AppError } from './errors';
import type { Session } from './sessions';

/** A call that hasn't finished after this long is taken to have died. */
const RUNNING_MS = 3 * 60_000;

const today = () => gte(aiCalls.createdAt, new Date(new Date().toISOString().slice(0, 10)));

/** IP addresses are only kept as a keyed hash, different each day. */
export function hashIp(ip: string): string {
  const secret = process.env.IP_HASH_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    console.error('IP_HASH_SECRET is not set, so analysis is off.');
    throw new AppError(503, 'Analysis isn’t set up on this server.');
  }
  return createHmac('sha256', secret ?? 'development-only')
    .update(`${new Date().toISOString().slice(0, 10)} ${ip}`)
    .digest('hex');
}

export type Caller = Session & { ipHash: string };

async function used(db: Pick<Db, 'select'>, where: SQL) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(aiCalls)
    .where(and(where, eq(aiCalls.counted, true), today()));
  return row!.n;
}

export async function analysesLeft(db: Db, session: Session): Promise<number> {
  const config = aiConfig();
  const limit = session.isGuest ? config.guestPerDay : config.userPerDay;
  return Math.max(0, limit - (await used(db, eq(aiCalls.userId, session.userId))));
}

/** Books a call before it is made, or explains why it can't be. */
export function reserve(db: Db, caller: Caller, worstCaseUsd: number): Promise<string> {
  const config = aiConfig();
  return db.transaction(async (tx) => {
    // One booking at a time, so that requests sent together can't all slip under a limit.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('ai_calls'))`);

    const [running] = await tx
      .select({ id: aiCalls.id })
      .from(aiCalls)
      .where(
        and(eq(aiCalls.userId, caller.userId), eq(aiCalls.pending, true), gt(aiCalls.createdAt, new Date(Date.now() - RUNNING_MS))),
      )
      .limit(1);
    if (running) throw new AppError(409, 'An analysis is already running. Wait for it to finish.');

    const limit = caller.isGuest ? config.guestPerDay : config.userPerDay;
    if (
      (await used(tx, eq(aiCalls.userId, caller.userId))) >= limit ||
      (await used(tx, eq(aiCalls.sessionHash, caller.sessionHash))) >= limit
    )
      throw new AppError(429, `You’ve used all ${limit} of today’s analyses. More arrive at midnight UTC.`);
    if ((await used(tx, eq(aiCalls.ipHash, caller.ipHash))) >= config.ipPerDay)
      throw new AppError(429, 'Your network has reached today’s limit. Try again after midnight UTC.');

    const [spent] = await tx
      .select({ usd: sql<number>`coalesce(sum(${aiCalls.costUsd}), 0)::float8` })
      .from(aiCalls)
      .where(today());
    if (spent!.usd + worstCaseUsd > config.dailyCapUsd)
      throw new AppError(503, 'Analysis is switched off for today because the site reached its daily limit. It returns at midnight UTC.');

    const [row] = await tx
      .insert(aiCalls)
      .values({ userId: caller.userId, sessionHash: caller.sessionHash, ipHash: caller.ipHash, costUsd: worstCaseUsd })
      .returning({ id: aiCalls.id });
    return row!.id;
  });
}

export async function settle(db: Db, id: string, outcome: { costUsd: number; counted: boolean }) {
  await db.update(aiCalls).set({ ...outcome, pending: false }).where(eq(aiCalls.id, id));
}
