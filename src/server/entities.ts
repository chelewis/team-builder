/** Every query here filters by owner: that filter is the access control. */
import { and, asc, count, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client';
import { attributes, entities, users } from '../db/schema';
import type { EntityDto } from '../lib/api-types';
import { parseImport } from '../lib/import-export';
import { LIMITS } from '../lib/limits';
import type { Attribute } from '../lib/types';
import type { EntityInput } from '../lib/validation';
import { AppError, notFound } from './errors';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const nameTaken = () => new AppError(409, 'Another entity already has that name.');

/** Postgres reports a unique index violation as 23505. */
async function uniqueName<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    const code = (e as { cause?: { code?: string }; code?: string }).cause?.code ?? (e as { code?: string }).code;
    if (code === '23505') throw nameTaken();
    throw e;
  }
}

/** Serialises one user's writes, so that limits can't be passed by sending requests at once. */
export const lockUser = (tx: Tx, userId: string) =>
  tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');

const owned = (userId: string, id: string) => and(eq(entities.id, id), eq(entities.ownerId, userId));

const rows = (entityId: string, list: Attribute[]) =>
  list.map((a, position) => ({
    entityId,
    position,
    key: a.key,
    type: a.type,
    textValue: a.type === 'text' ? a.value : null,
    numberValue: a.type === 'number' ? a.value : null,
    unit: a.type === 'number' && a.unit ? a.unit : null,
  }));

async function assertRoom(tx: Tx, userId: string, adding: number) {
  // Deleted entities count too, so that delete-and-create can't grow the table without end.
  const [row] = await tx.select({ n: count() }).from(entities).where(eq(entities.ownerId, userId));
  if (row!.n + adding > LIMITS.entitiesPerUser)
    throw new AppError(409, `You’ve reached the limit of ${LIMITS.entitiesPerUser} entities.`);
}

export async function insertEntity(tx: Tx, userId: string, input: EntityInput): Promise<string> {
  const [row] = await tx
    .insert(entities)
    .values({ ownerId: userId, name: input.name, isPrivatePerson: input.isPrivatePerson })
    .returning({ id: entities.id });
  if (input.attributes.length) await tx.insert(attributes).values(rows(row!.id, input.attributes));
  return row!.id;
}

async function writeEntity(tx: Tx, userId: string, id: string, input: EntityInput) {
  const updated = await tx
    .update(entities)
    .set({ name: input.name, isPrivatePerson: input.isPrivatePerson, updatedAt: new Date() })
    .where(and(owned(userId, id), isNull(entities.deletedAt)))
    .returning({ id: entities.id });
  if (!updated.length) throw notFound();
  await tx.delete(attributes).where(eq(attributes.entityId, id));
  if (input.attributes.length) await tx.insert(attributes).values(rows(id, input.attributes));
}

export const createEntity = (db: Db, userId: string, input: EntityInput) =>
  uniqueName(() =>
    db.transaction(async (tx) => {
      await lockUser(tx, userId);
      await assertRoom(tx, userId, 1);
      return insertEntity(tx, userId, input);
    }),
  );

export const updateEntity = (db: Db, userId: string, id: string, input: EntityInput) =>
  uniqueName(() => db.transaction((tx) => writeEntity(tx, userId, id, input)));

export async function deleteEntity(db: Db, userId: string, id: string) {
  const done = await db
    .update(entities)
    .set({ deletedAt: new Date() })
    .where(and(owned(userId, id), isNull(entities.deletedAt)))
    .returning({ id: entities.id });
  if (!done.length) throw notFound();
}

export const restoreEntity = (db: Db, userId: string, id: string) =>
  uniqueName(async () => {
    const done = await db
      .update(entities)
      .set({ deletedAt: null })
      .where(and(owned(userId, id), isNotNull(entities.deletedAt)))
      .returning({ id: entities.id });
    if (!done.length) throw notFound();
  });

export async function listEntities(db: Db, userId: string): Promise<EntityDto[]> {
  const list = await db
    .select()
    .from(entities)
    .where(and(eq(entities.ownerId, userId), isNull(entities.deletedAt)))
    .orderBy(asc(entities.createdAt), asc(sql`lower(${entities.name})`));
  if (!list.length) return [];
  const attrs = await db
    .select()
    .from(attributes)
    .where(inArray(attributes.entityId, list.map((e) => e.id)))
    .orderBy(asc(attributes.position));
  return list.map((e) => ({
    id: e.id,
    name: e.name,
    isPrivatePerson: e.isPrivatePerson,
    attributes: attrs
      .filter((a) => a.entityId === e.id)
      .map((a): Attribute =>
        a.type === 'number'
          ? { key: a.key, type: 'number', value: a.numberValue!, ...(a.unit ? { unit: a.unit } : {}) }
          : { key: a.key, type: 'text', value: a.textValue! },
      ),
  }));
}

/** All or nothing. An entity with the same name is replaced and keeps its private setting. */
export async function importEntities(db: Db, userId: string, source: string): Promise<number> {
  const incoming = parseImport(source);
  await uniqueName(() =>
    db.transaction(async (tx) => {
      await lockUser(tx, userId);
      const existing = await tx
        .select({ id: entities.id, name: entities.name, isPrivatePerson: entities.isPrivatePerson })
        .from(entities)
        .where(and(eq(entities.ownerId, userId), isNull(entities.deletedAt)));
      const byName = new Map(existing.map((e) => [e.name.toLowerCase(), e]));
      await assertRoom(tx, userId, incoming.filter((x) => !byName.has(x.name.toLowerCase())).length);
      for (const item of incoming) {
        const hit = byName.get(item.name.toLowerCase());
        if (hit) await writeEntity(tx, userId, hit.id, { ...item, isPrivatePerson: hit.isPrivatePerson });
        else await insertEntity(tx, userId, { ...item, isPrivatePerson: false });
      }
    }),
  );
  return incoming.length;
}
