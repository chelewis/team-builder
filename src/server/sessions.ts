import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt } from 'drizzle-orm';
import type { Db } from '../db/client';
import { sessions, users } from '../db/schema';
import { seedGuest } from './seed';

export const SESSION_DAYS = 90;
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export type Session = { userId: string; sessionHash: string; isGuest: boolean };

export async function findSession(db: Db, token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  const [row] = await db
    .select({ userId: sessions.userId, sessionHash: sessions.tokenHash, isGuest: users.isGuest })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())));
  return row ?? null;
}

export const findUser = async (db: Db, token: string | undefined) => (await findSession(db, token))?.userId ?? null;

/** A new guest with the sample team, and the token for their cookie. */
export async function createGuest(db: Db) {
  const token = randomBytes(32).toString('base64url');
  const userId = await db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({}).returning({ id: users.id });
    await tx.insert(sessions).values({
      tokenHash: hash(token),
      userId: user!.id,
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
    });
    await seedGuest(tx, user!.id);
    return user!.id;
  });
  return { userId, token };
}
