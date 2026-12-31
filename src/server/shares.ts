import { randomBytes } from 'node:crypto';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { analyses, entities, shares, teams } from '../db/schema';
import { LIMITS } from '../lib/limits';
import { redactForPublic, type PublicPayload } from '../lib/share/redact';
import { lockUser } from './entities';
import { AppError, notFound } from './errors';

/** A team's analysis, only if this user owns it. */
async function load(db: Db, userId: string, teamId: string, analysisId?: string) {
  const [row] = await db
    .select({ teamName: teams.name, analysis: analyses })
    .from(analyses)
    .innerJoin(teams, eq(teams.id, analyses.teamId))
    .where(
      and(
        eq(teams.id, teamId),
        eq(teams.ownerId, userId),
        isNull(teams.deletedAt),
        analysisId ? eq(analyses.id, analysisId) : undefined,
      ),
    )
    .orderBy(desc(analyses.createdAt))
    .limit(1);
  if (!row) throw new AppError(404, 'Analyze this team before sharing it.');

  // Private then, or private now: either is enough to hide someone by default.
  const marked = await db
    .select({ name: entities.name })
    .from(entities)
    .where(and(eq(entities.ownerId, userId), eq(entities.isPrivatePerson, true)));
  const privateNow = new Set(marked.map((e) => e.name.toLowerCase()));
  const members = row.analysis.inputSnapshot.members.map((m) => ({
    ...m,
    isPrivatePerson: m.isPrivatePerson || privateNow.has(m.name.toLowerCase()),
  }));
  return { ...row, members };
}

function payloadFor(found: Awaited<ReturnType<typeof load>>, visible: string[] | undefined) {
  // With no choice made, private people are hidden.
  const chosen = new Set(visible ?? found.members.filter((m) => !m.isPrivatePerson).map((m) => m.name));
  return {
    chosen,
    payload: redactForPublic({
      teamName: found.teamName,
      context: found.analysis.inputSnapshot.context,
      members: found.members,
      result: found.analysis.result,
      visible: chosen,
    }),
  };
}

export type SharePreview = {
  analysisId: string;
  payload: PublicPayload;
  members: { name: string; isPrivatePerson: boolean; visible: boolean }[];
  links: { slug: string; createdAt: string }[];
};

export async function previewShare(db: Db, userId: string, teamId: string, visible?: string[]): Promise<SharePreview> {
  const found = await load(db, userId, teamId);
  const { chosen, payload } = payloadFor(found, visible);
  const links = await db
    .select({ slug: shares.slug, createdAt: shares.createdAt })
    .from(shares)
    .innerJoin(analyses, eq(analyses.id, shares.analysisId))
    .where(and(eq(analyses.teamId, teamId), isNull(shares.revokedAt)))
    .orderBy(desc(shares.createdAt));
  return {
    analysisId: found.analysis.id,
    payload,
    members: found.members.map((m) => ({ name: m.name, isPrivatePerson: m.isPrivatePerson, visible: chosen.has(m.name) })),
    links: links.map((l) => ({ slug: l.slug, createdAt: l.createdAt.toISOString() })),
  };
}

const ownedSlugs = (db: Pick<Db, 'select'>, userId: string) =>
  db
    .select({ slug: shares.slug })
    .from(shares)
    .innerJoin(analyses, eq(analyses.id, shares.analysisId))
    .innerJoin(teams, eq(teams.id, analyses.teamId))
    .where(eq(teams.ownerId, userId));

/** The page is rebuilt here from the same analysis the preview showed; nothing public comes from the browser. */
export async function createShare(db: Db, userId: string, teamId: string, analysisId: string, visible: string[]) {
  const found = await load(db, userId, teamId, analysisId);
  const { payload } = payloadFor(found, visible);
  const slug = randomBytes(12).toString('base64url');
  await db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [row] = await tx
      .select({ n: count() })
      .from(shares)
      .where(and(isNull(shares.revokedAt), inArray(shares.slug, ownedSlugs(tx, userId))));
    if (row!.n >= LIMITS.sharesPerUser)
      throw new AppError(409, `You have ${LIMITS.sharesPerUser} live links. Turn one off first.`);
    await tx.insert(shares).values({ slug, analysisId, publicPayload: payload });
  });
  return { slug };
}

export async function revokeShare(db: Db, userId: string, slug: string) {
  const done = await db
    .update(shares)
    .set({ revokedAt: new Date() })
    .where(and(eq(shares.slug, slug), isNull(shares.revokedAt), inArray(shares.slug, ownedSlugs(db, userId))))
    .returning({ slug: shares.slug });
  if (!done.length) throw notFound();
}

/** For visitors. Only the stored payload leaves here; revoked links and deleted teams give nothing. */
export async function publicShare(db: Db, slug: string): Promise<PublicPayload | null> {
  if (!/^[\w-]{16}$/.test(slug)) return null;
  const [row] = await db
    .select({ payload: shares.publicPayload })
    .from(shares)
    .innerJoin(analyses, eq(analyses.id, shares.analysisId))
    .innerJoin(teams, eq(teams.id, analyses.teamId))
    .where(and(eq(shares.slug, slug), isNull(shares.revokedAt), isNull(teams.deletedAt)));
  return row?.payload ?? null;
}
