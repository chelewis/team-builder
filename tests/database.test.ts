/** Runs against a real Postgres. Set TEST_DATABASE_URL to a database that may be wiped. */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client';
import * as schema from '../src/db/schema';
import * as E from '../src/server/entities';
import { assertSameOrigin } from '../src/server/http';
import { createGuest, findUser } from '../src/server/sessions';
import * as T from '../src/server/teams';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('database', () => {
  let pool: Pool;
  let db: Db;
  let alice: string;
  let mallory: string;

  const entity = (name: string) => ({ name, isPrivatePerson: false, attributes: [] });
  const state = async (user: string) => ({ entities: await E.listEntities(db, user), teams: await T.listTeams(db, user) });

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle(pool, { schema });
    await db.execute(sql`drop schema if exists public cascade`);
    await db.execute(sql`drop schema if exists drizzle cascade`);
    await db.execute(sql`create schema public`);
    await migrate(db, { migrationsFolder: 'drizzle' });
    alice = (await createGuest(db)).userId;
    mallory = (await createGuest(db)).userId;
  });
  afterAll(() => pool.end());

  it('finds a user by their token only', async () => {
    const { userId, token } = await createGuest(db);
    expect(await findUser(db, token)).toBe(userId);
    expect(await findUser(db, `${token}x`)).toBeNull();
    expect(await findUser(db, undefined)).toBeNull();
  });

  it('gives a new guest the sample team', async () => {
    const { entities, teams } = await state(alice);
    expect(entities.map((e) => e.name).sort()).toEqual(['Claw hammer', 'Jazz', 'Napoleon']);
    expect(teams[0]!.memberIds).toHaveLength(3);
  });

  it('stops one user reading or changing another’s data', async () => {
    const before = await state(alice);
    const theirEntity = before.entities[0]!.id;
    const theirTeam = before.teams[0]!.id;
    const myTeam = (await state(mallory)).teams[0]!.id;
    const myEntity = (await state(mallory)).entities[0]!.id;

    const attempts = [
      () => E.updateEntity(db, mallory, theirEntity, entity('Hacked')),
      () => E.deleteEntity(db, mallory, theirEntity),
      () => E.restoreEntity(db, mallory, theirEntity),
      () => T.renameTeam(db, mallory, theirTeam, 'Hacked'),
      () => T.deleteTeam(db, mallory, theirTeam),
      () => T.restoreTeam(db, mallory, theirTeam),
      () => T.addMember(db, mallory, theirTeam, myEntity),
      () => T.addMember(db, mallory, myTeam, theirEntity),
      () => T.removeMember(db, mallory, theirTeam, theirEntity),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ status: 404 });

    expect(await state(alice)).toEqual(before);
    const seen = await state(mallory);
    expect(seen.entities.map((e) => e.id)).not.toContain(theirEntity);
    expect(seen.teams.map((t) => t.id)).not.toContain(theirTeam);
  });

  it('keeps names unique per user, ignoring case', async () => {
    await expect(E.createEntity(db, alice, entity('jazz'))).rejects.toMatchObject({ status: 409 });
    await expect(E.createEntity(db, mallory, entity('Only mine'))).resolves.toBeTruthy();
    await expect(E.createEntity(db, alice, entity('Only mine'))).resolves.toBeTruthy();
  });

  it('brings a deleted entity back into its team', async () => {
    const jazz = (await state(alice)).entities.find((e) => e.name === 'Jazz')!;
    await E.deleteEntity(db, alice, jazz.id);
    expect((await state(alice)).teams[0]!.memberIds).toHaveLength(2);
    await E.restoreEntity(db, alice, jazz.id);
    expect((await state(alice)).teams[0]!.memberIds).toContain(jazz.id);
  });

  it('never lets a team pass six, even when asked all at once', async () => {
    const team = await T.createTeam(db, alice, 'Crowd');
    const ids = [];
    for (let i = 0; i < 9; i++) ids.push(await E.createEntity(db, alice, entity(`Extra ${i}`)));
    await Promise.allSettled(ids.map((id) => T.addMember(db, alice, team, id)));
    expect((await state(alice)).teams.find((t) => t.id === team)!.memberIds).toHaveLength(6);
  });

  it('imports all or nothing, replacing by name and keeping the private setting', async () => {
    await E.createEntity(db, alice, { name: 'Sam', isPrivatePerson: true, attributes: [] });
    await E.importEntities(db, alice, `{'sam': {'Skill': 'Welding'}, 'Kite': {}}`);
    const sam = (await state(alice)).entities.find((e) => e.name.toLowerCase() === 'sam')!;
    expect(sam).toMatchObject({ isPrivatePerson: true, attributes: [{ key: 'Skill', value: 'Welding' }] });
    await expect(E.importEntities(db, alice, '{"Fine": {}, "Bad": {"x": true}}')).rejects.toThrow();
    expect((await state(alice)).entities.map((e) => e.name)).not.toContain('Fine');
  });

  it('has the database itself enforce one value of the right type', async () => {
    const id = await E.createEntity(db, alice, entity('Constraint'));
    const insert = (key: string, type: 'text' | 'number', textValue: string | null, numberValue: number | null) =>
      db.insert(schema.attributes).values({ entityId: id, key, type, textValue, numberValue, position: 0 });
    await expect(insert('both', 'text', 'a', 1)).rejects.toThrow();
    await expect(insert('neither', 'number', null, null)).rejects.toThrow();
    await expect(insert('wrong', 'number', 'a', null)).rejects.toThrow();
    await insert('Fine', 'text', 'a', null);
    await expect(insert('fine', 'text', 'b', null)).rejects.toThrow();
  });
});

describe('same-origin check', () => {
  const request = (headers: Record<string, string>) => new Request('http://site.test/api/x', { method: 'POST', headers });
  it('allows the site itself', () => {
    expect(() => assertSameOrigin(request({ host: 'site.test', origin: 'http://site.test' }))).not.toThrow();
  });
  it('refuses other sites', () => {
    expect(() => assertSameOrigin(request({ host: 'site.test', origin: 'http://evil.test' }))).toThrow();
    expect(() => assertSameOrigin(request({ host: 'site.test', 'sec-fetch-site': 'cross-site' }))).toThrow();
  });
});
