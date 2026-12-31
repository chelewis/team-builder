/** Runs against a real Postgres. Set TEST_DATABASE_URL to a database that may be wiped. */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../src/db/client';
import * as schema from '../src/db/schema';
import * as E from '../src/server/entities';
import { assertSameOrigin } from '../src/server/http';
import { reply } from '../e2e/stub-openai.mjs';
import type { ModelClient } from '../src/lib/analysis/analyze';
import { analyzeAndSave, teamsWithAnalyses } from '../src/server/analyses';
import { importResume } from '../src/server/resume';
import * as S from '../src/server/shares';
import { analysesLeft, type Caller } from '../src/server/quota';
import { createGuest, findSession, findUser } from '../src/server/sessions';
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
      () => T.updateTeam(db, mallory, theirTeam, { name: 'Hacked', context: 'Hacked' }),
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

describe.skipIf(!url)('analysis', () => {
  let pool: Pool;
  let db: Db;

  beforeAll(async () => {
    pool = new Pool({ connectionString: url });
    db = drizzle(pool, { schema });
  });
  afterAll(() => pool.end());
  // Each test starts with no calls on the books and the normal limits.
  beforeEach(async () => {
    await db.delete(schema.aiCalls);
    vi.unstubAllEnvs();
  });

  let ips = 0;
  async function visitor(ipHash = `ip-${ips++}`) {
    const { token } = await createGuest(db);
    const caller: Caller = { ...(await findSession(db, token))!, ipHash };
    const teamId = (await T.listTeams(db, caller.userId))[0]!.id;
    const view = async () =>
      (await teamsWithAnalyses(db, caller.userId, await E.listEntities(db, caller.userId))).find((t) => t.id === teamId)!.analysis;
    return { caller, teamId, view };
  }

  type Fake = 'good' | 'refusal' | 'garbage' | 'down' | 'silent';
  function fake(kind: Fake = 'good') {
    const calls = { n: 0 };
    const client: ModelClient = {
      async create(request) {
        calls.n++;
        if (kind === 'down') throw Object.assign(new Error(), { status: 500 });
        if (kind === 'silent') throw new Error('timeout');
        const input = request.input as string;
        const names = (JSON.parse(input.slice(input.indexOf('[')).split('\n')[0]!) as { name: string }[]).map((m) => m.name);
        const part =
          kind === 'refusal'
            ? { type: 'refusal', refusal: 'no' }
            : { type: 'output_text', text: kind === 'good' ? JSON.stringify(reply(names)) : 'BANANA' };
        return {
          model: 'served', status: 'completed', output: [{ type: 'message', content: [part] }],
          usage: { input_tokens: 1000, output_tokens: 1000 },
        } as never;
      },
    };
    return { calls, make: () => client };
  }

  const ask = (v: Awaited<ReturnType<typeof visitor>>, client: ReturnType<typeof fake>, fresh = false, useGeneralKnowledge = true) =>
    analyzeAndSave(db, v.caller, { teamId: v.teamId, fresh, useGeneralKnowledge }, client.make);
  const spent = async () => (await db.select().from(schema.aiCalls)).reduce((s, c) => s + c.costUsd, 0);

  it('saves a checked result and reuses it without paying again', async () => {
    const v = await visitor();
    const ai = fake();
    expect((await v.view())!.example).toBe(true);
    await ask(v, ai);
    const first = (await v.view())!;
    expect(first.outOfDate).toBe(false);
    expect(JSON.stringify(first.result)).not.toContain('Nobody Real');
    expect(await ask(v, ai)).toEqual({ reused: true });
    expect(ai.calls.n).toBe(1);
    await ask(v, ai, true);
    expect(ai.calls.n).toBe(2);
    await ask(v, ai, false, false);
    expect(ai.calls.n).toBe(3);
    expect(await analysesLeft(db, v.caller)).toBe(2);
    expect(await spent()).toBeCloseTo(3 * 0.012);
  });

  it('keeps the old result readable and out of date after a member changes', async () => {
    const v = await visitor();
    await ask(v, fake());
    const jazz = (await E.listEntities(db, v.caller.userId)).find((e) => e.name === 'Jazz')!;
    await E.updateEntity(db, v.caller.userId, jazz.id, { name: 'Bebop', isPrivatePerson: true, attributes: [] });
    expect(await v.view()).toMatchObject({ outOfDate: true, previousBest: null });
  });

  it('goes out of date when the context changes, and keeps the one it was made with', async () => {
    const v = await visitor();
    const { userId } = v.caller;
    const ai = fake();
    await ask(v, ai);
    await T.updateTeam(db, userId, v.teamId, { context: 'Planning a wedding' });
    expect(await v.view()).toMatchObject({ outOfDate: true, context: '' });
    await ask(v, ai);
    expect(await v.view()).toMatchObject({ outOfDate: false, context: 'Planning a wedding' });
    // Renaming leaves the context alone; clearing it brings back the first result for free.
    await T.updateTeam(db, userId, v.teamId, { name: 'Renamed' });
    expect((await v.view())!.outOfDate).toBe(false);
    await T.updateTeam(db, userId, v.teamId, { context: '' });
    await ask(v, ai);
    expect(await v.view()).toMatchObject({ outOfDate: false, context: '' });
    expect(ai.calls.n).toBe(2);
  });

  it('won’t analyze or reuse across users', async () => {
    const a = await visitor();
    const b = await visitor();
    const ai = fake();
    await ask(a, ai);
    await expect(ask({ ...b, teamId: a.teamId }, ai)).rejects.toMatchObject({ status: 404 });
    // The same starter data, but another user's result is never handed over.
    await ask(b, ai);
    expect(ai.calls.n).toBe(2);
  });

  it('limits each user, even with requests sent at once', async () => {
    vi.stubEnv('LIMIT_GUEST_PER_DAY', '1');
    const v = await visitor();
    const ai = fake();
    const results = await Promise.allSettled([ask(v, ai, true), ask(v, ai, true), ask(v, ai, true)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(ai.calls.n).toBe(1);
    await expect(ask(v, ai, true)).rejects.toMatchObject({ status: 429 });
  });

  it('limits an IP address across guests', async () => {
    vi.stubEnv('LIMIT_IP_PER_DAY', '1');
    await ask(await visitor('shared'), fake());
    await expect(ask(await visitor('shared'), fake())).rejects.toMatchObject({ status: 429 });
  });

  it('switches off at the spending cap without calling the model', async () => {
    vi.stubEnv('DAILY_SPEND_CAP_USD', '0');
    const ai = fake();
    await expect(ask(await visitor(), ai)).rejects.toMatchObject({ status: 503, message: expect.stringContaining('daily limit') });
    expect(ai.calls.n).toBe(0);
  });

  it.each([
    // kind, status, analyses left afterwards, whether money is on the books
    ['refusal', 422, 4, true],
    ['garbage', 502, 4, true],
    ['down', 502, 5, false],
    // No answer at all may still be billed, so the money stays booked but the user isn't charged.
    ['silent', 502, 5, true],
  ] as const)('gives a clear message and fair accounting on %s', async (kind, status, left, paid) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const v = await visitor();
    await expect(ask(v, fake(kind))).rejects.toMatchObject({ status, message: expect.stringMatching(/analy|AI service/i) });
    expect(await analysesLeft(db, v.caller)).toBe(left);
    expect((await spent()) > 0).toBe(paid);
    expect((await v.view())!.example).toBe(true);
    log.mockRestore();
  });

  it('limits resume imports separately, and keeps none of the text', async () => {
    vi.stubEnv('LIMIT_GUEST_RESUMES_PER_DAY', '1');
    const v = await visitor();
    const text = `Zebedee Quillfeather keeps bees and repairs clocks. ${'Long history of both. '.repeat(5)}`;
    const found = {
      isResume: true, name: 'Zebedee', jobs: [],
      attributes: [{ name: 'Hobby', type: 'text', value: 'Bees', unit: '', quote: 'keeps bees' }],
    };
    const client = () => ({
      async create() {
        return {
          model: 'm', status: 'completed',
          output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(found) }] }],
          usage: { input_tokens: 1000, output_tokens: 1000 },
        } as never;
      },
    });
    await expect(importResume(db, v.caller, text, client)).resolves.toMatchObject({ name: 'Zebedee' });
    await expect(importResume(db, v.caller, text, client)).rejects.toMatchObject({ status: 429 });
    expect(await analysesLeft(db, v.caller)).toBe(5);
    const stored = await db.execute(sql`
      select (select json_agg(c)::text from ai_calls c) || (select json_agg(e)::text from entities e)
          || (select json_agg(a)::text from attributes a) || coalesce((select json_agg(n)::text from analyses n), '') as everything`);
    expect(String(stored.rows[0]!.everything)).not.toContain('Quillfeather');
  });

  it('shares a redacted copy that only its owner can turn off', async () => {
    const v = await visitor();
    await E.importEntities(db, v.caller.userId, `{"Quilla Vance": {"Hobby": "Falconry"}}`);
    const mine = await E.listEntities(db, v.caller.userId);
    const quilla = mine.find((e) => e.name === 'Quilla Vance')!;
    await T.addMember(db, v.caller.userId, v.teamId, quilla.id);
    await ask(v, fake());
    // Marked private only after the analysis was made: still hidden by default.
    await E.updateEntity(db, v.caller.userId, quilla.id, { name: quilla.name, isPrivatePerson: true, attributes: quilla.attributes });

    const userId = v.caller.userId;
    const preview = await S.previewShare(db, userId, v.teamId);
    expect(preview.members.find((m) => m.name === 'Quilla Vance')!.visible).toBe(false);
    const { slug } = await S.createShare(db, userId, v.teamId, preview.analysisId, preview.members.filter((m) => m.visible).map((m) => m.name));
    const page = await S.publicShare(db, slug);
    expect(page).toEqual(preview.payload);
    expect(JSON.stringify(page)).not.toMatch(/Quilla|Vance|Falconry/);

    const other = await visitor();
    await expect(S.previewShare(db, other.caller.userId, v.teamId)).rejects.toMatchObject({ status: 404 });
    await expect(S.createShare(db, other.caller.userId, v.teamId, preview.analysisId, [])).rejects.toMatchObject({ status: 404 });
    await expect(S.createShare(db, other.caller.userId, other.teamId, preview.analysisId, [])).rejects.toMatchObject({ status: 404 });
    await expect(S.revokeShare(db, other.caller.userId, slug)).rejects.toMatchObject({ status: 404 });
    expect(await S.publicShare(db, slug)).not.toBeNull();

    // Deleting the team takes the page down; undo brings it back; turning it off is final.
    await T.deleteTeam(db, userId, v.teamId);
    expect(await S.publicShare(db, slug)).toBeNull();
    await T.restoreTeam(db, userId, v.teamId);
    expect(await S.publicShare(db, slug)).not.toBeNull();
    await S.revokeShare(db, userId, slug);
    expect(await S.publicShare(db, slug)).toBeNull();
  });

  it('asks for two members and bounds how much data is sent', async () => {
    const v = await visitor();
    const ids = (await T.listTeams(db, v.caller.userId))[0]!.memberIds;
    const long = Array.from({ length: 50 }, (_, i) => ({ key: `k${i}`, type: 'text' as const, value: 'x'.repeat(400) }));
    await E.updateEntity(db, v.caller.userId, ids[0]!, { name: 'Wordy', isPrivatePerson: false, attributes: long });
    await expect(ask(v, fake())).rejects.toMatchObject({ status: 400, message: expect.stringContaining('too much detail') });
    for (const id of ids.slice(1)) await T.removeMember(db, v.caller.userId, v.teamId, id);
    await expect(ask(v, fake())).rejects.toMatchObject({ status: 400 });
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
  it('trusts the browser’s own header when a proxy rewrites Origin', () => {
    const headers = { host: 'site.test', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' };
    expect(() => assertSameOrigin(request(headers))).not.toThrow();
  });
});
