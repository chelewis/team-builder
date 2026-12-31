import { describe, expect, it } from 'vitest';
import type { Analysis } from '../src/lib/analysis/schema';
import { HIDDEN_HEADLINE, redactForPublic } from '../src/lib/share/redact';
import type { Member } from '../src/lib/types';

const text = (key: string, value: string) => ({ key, type: 'text' as const, value });
const members: Member[] = [
  { name: 'Priya Raman', isPrivatePerson: true, attributes: [text('Current role', 'Backend engineer at Northwind'), text('Top skills', 'SQL, Kubernetes')] },
  { name: 'Napoleon', isPrivatePerson: false, attributes: [text('Experience', 'Commanded armies')] },
  { name: 'Jazz', isPrivatePerson: false, attributes: [text('Method', 'Improvises over a shared structure')] },
];
const cite = (entity: string, attribute: string) => ({ entity, attribute });
const why = 'A sound reason.';
const result: Analysis = {
  best: { name: 'Launch rescue', why: 'Priya connects it all.', evidence: [] },
  runnersUp: [
    { name: 'Marching bands', why: 'Napoleon keeps time with Jazz.' },
    { name: 'Database bashes', why: 'Raman’s queries meet a drum solo.' },
  ],
  worst: { name: 'Silence', why: 'Nobody here is quiet.' },
  strengths: [
    { point: 'Orders arrive on time.', evidence: [cite('Napoleon', 'Experience')] },
    { point: 'The plumbing holds.', evidence: [cite('Priya Raman', 'Top skills')] },
  ],
  weaknesses: [
    { point: 'Too much engineering.', evidence: [] },
    { point: 'Nobody listens to the KUBERNETES person.', evidence: [] },
  ],
  improvements: ['Ask northwind for snacks.', 'Let Jazz decide the tempo.'],
  missing: { name: 'A conductor', why },
  roles: [
    { entity: 'Priya Raman', role: 'Wires things together' },
    { entity: 'Napoleon', role: 'Commands' },
    { entity: 'Jazz', role: 'Plan B' },
  ],
};

const share = (visible: string[], teamName = 'Priya and friends') =>
  redactForPublic({ teamName, members, result, visible: new Set(visible) });

describe('public payload with a hidden person', () => {
  const payload = share(['Napoleon', 'Jazz']);
  const all = JSON.stringify(payload).toLowerCase();

  it.each(['priya', 'raman', 'northwind', 'kubernetes', 'sql', 'engineer', 'backend', 'top skills'])(
    'never contains “%s”',
    (secret) => expect(all).not.toContain(secret),
  );
  it('keeps what doesn’t involve them', () => {
    expect(payload.members.map((m) => m.name)).toEqual(['Private member 1', 'Napoleon', 'Jazz']);
    expect(payload.runnersUp.map((d) => d.name)).toEqual(['Marching bands']);
    expect(payload.strengths).toHaveLength(1);
    expect(payload.improvements).toEqual(['Let Jazz decide the tempo.']);
    expect(payload.roles.map((r) => r.entity)).toEqual(['Napoleon', 'Jazz']);
    expect(payload.best).toEqual({ name: 'Launch rescue', why: '', evidence: [] });
    expect(payload.teamName).toBe('A team');
    expect(payload.trimmed).toBe(true);
  });
});

describe('the headline', () => {
  const best = { name: 'Launch rescue', why: 'Priya connects it all.', evidence: [cite('Priya Raman', 'Top skills'), cite('Jazz', 'Method')] };
  const make = (b: Analysis['best']) =>
    redactForPublic({ teamName: 'x', members, result: { ...result, best: b }, visible: new Set(['Napoleon', 'Jazz']) }).best;

  it('stays when only its explanation and citations involve a hidden person', () => {
    expect(make(best)).toEqual({ name: 'Launch rescue', why: '', evidence: [cite('Jazz', 'Method')] });
  });
  it('goes when its own words do', () => {
    expect(make({ ...best, name: 'Database rescue', why: 'w' }).name).toBe('Database rescue');
    expect(make({ ...best, name: 'Backend rescue' })).toEqual({ name: HIDDEN_HEADLINE, why: '', evidence: [] });
  });
});

describe('other cases', () => {
  it('shows everything when the owner chooses to', () => {
    const payload = share(members.map((m) => m.name));
    expect(payload).toMatchObject({ teamName: 'Priya and friends', trimmed: false, best: result.best });
    expect(payload.roles).toHaveLength(3);
  });
  it('hides a visible member whose name gives a hidden one away', () => {
    const payload = redactForPublic({
      teamName: 'x',
      members: [...members.slice(0, 2), { name: 'Priya’s hammer', isPrivatePerson: false, attributes: [] }],
      result,
      visible: new Set(['Napoleon', 'Priya’s hammer']),
    });
    expect(JSON.stringify(payload)).not.toContain('Priya');
  });
  it('matches names written without spaces', () => {
    const payload = redactForPublic({
      teamName: 'x',
      members: [{ name: '田中', isPrivatePerson: true, attributes: [] }, members[2]!],
      result: { ...result, improvements: ['田中さんに聞く', 'ok'] },
      visible: new Set(['Jazz']),
    });
    expect(payload.improvements).toEqual(['ok']);
  });
  it('hides a context that mentions a hidden person', () => {
    const make = (context: string) =>
      redactForPublic({ teamName: 'x', context, members, result, visible: new Set(['Napoleon', 'Jazz']) }).context;
    expect(make('Planning Priya’s wedding')).toBe('');
    expect(make('Planning a wedding')).toBe('Planning a wedding');
  });
  it('never includes attribute values', () => {
    expect(JSON.stringify(share(members.map((m) => m.name), 'x'))).not.toContain('Commanded armies');
  });
});
