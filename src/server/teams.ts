/** Every query here filters by owner: that filter is the access control. */
import { and, asc, count, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { entities, teamMembers, teams } from '../db/schema';
import type { TeamDto } from '../lib/api-types';
import { LIMITS } from '../lib/limits';
import { lockUser, type Tx } from './entities';
import { AppError, notFound } from './errors';

const live = (userId: string, id: string) =>
  and(eq(teams.id, id), eq(teams.ownerId, userId), isNull(teams.deletedAt));

export async function listTeams(db: Db, userId: string): Promise<Omit<TeamDto, 'analysis'>[]> {
  const mine = and(eq(teams.ownerId, userId), isNull(teams.deletedAt));
  const list = await db.select().from(teams).where(mine).orderBy(asc(teams.createdAt));
  const members = await db
    .select({ teamId: teamMembers.teamId, entityId: teamMembers.entityId })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .innerJoin(entities, eq(entities.id, teamMembers.entityId))
    .where(and(mine, isNull(entities.deletedAt)))
    .orderBy(asc(teamMembers.position));
  return list.map((t) => ({
    id: t.id,
    name: t.name,
    context: t.context ?? '',
    memberIds: members.filter((m) => m.teamId === t.id).map((m) => m.entityId),
  }));
}

export const createTeam = (db: Db, userId: string, name: string) =>
  db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [row] = await tx.select({ n: count() }).from(teams).where(eq(teams.ownerId, userId));
    if (row!.n >= LIMITS.teamsPerUser) throw new AppError(409, `You’ve reached the limit of ${LIMITS.teamsPerUser} teams.`);
    const [team] = await tx.insert(teams).values({ ownerId: userId, name }).returning({ id: teams.id });
    return team!.id;
  });

async function touch(tx: Tx | Db, userId: string, id: string, set: Partial<typeof teams.$inferInsert> = {}) {
  const done = await tx
    .update(teams)
    .set({ ...set, updatedAt: new Date() })
    .where(live(userId, id))
    .returning({ id: teams.id });
  if (!done.length) throw notFound();
}

export const updateTeam = (db: Db, userId: string, id: string, { name, context }: { name?: string; context?: string }) =>
  touch(db, userId, id, {
    ...(name === undefined ? {} : { name }),
    ...(context === undefined ? {} : { context: context || null }),
  });

export const deleteTeam = (db: Db, userId: string, id: string) => touch(db, userId, id, { deletedAt: new Date() });

export async function restoreTeam(db: Db, userId: string, id: string) {
  const done = await db
    .update(teams)
    .set({ deletedAt: null })
    .where(and(eq(teams.id, id), eq(teams.ownerId, userId), isNotNull(teams.deletedAt)))
    .returning({ id: teams.id });
  if (!done.length) throw notFound();
}

export const addMember = (db: Db, userId: string, teamId: string, entityId: string) =>
  db.transaction(async (tx) => {
    // Updating the team first locks its row, so two additions can't both take the last place.
    await touch(tx, userId, teamId);
    const [entity] = await tx
      .select({ id: entities.id })
      .from(entities)
      .where(and(eq(entities.id, entityId), eq(entities.ownerId, userId), isNull(entities.deletedAt)));
    if (!entity) throw notFound();
    const current = await tx
      .select({ entityId: teamMembers.entityId, position: teamMembers.position, deletedAt: entities.deletedAt })
      .from(teamMembers)
      .innerJoin(entities, eq(entities.id, teamMembers.entityId))
      .where(eq(teamMembers.teamId, teamId));
    if (current.some((m) => m.entityId === entityId)) return;
    const present = current.filter((m) => !m.deletedAt);
    if (present.length >= LIMITS.membersPerTeam) throw new AppError(409, 'A team holds at most six members.');
    // Places held by deleted entities are given up once the team changes.
    for (const gone of current.filter((m) => m.deletedAt)) {
      await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.entityId, gone.entityId)));
    }
    const position = Math.max(-1, ...present.map((m) => m.position)) + 1;
    await tx.insert(teamMembers).values({ teamId, entityId, position });
  });

export const removeMember = (db: Db, userId: string, teamId: string, entityId: string) =>
  db.transaction(async (tx) => {
    await touch(tx, userId, teamId);
    await tx.delete(teamMembers).where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.entityId, entityId)));
  });
