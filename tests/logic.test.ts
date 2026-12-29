import { describe, expect, it } from 'vitest';
import { average, compare } from '../src/lib/compare';
import { parseImport, toExport } from '../src/lib/import-export';
import type { Attribute } from '../src/lib/types';
import { entitySchema } from '../src/lib/validation';

const num = (value: number, unit?: string): Attribute => ({ key: 'x', type: 'number', value, unit });
const txt = (value: string): Attribute => ({ key: 'x', type: 'text', value });

describe('JSON import', () => {
  const planExample = `{
    "CHE LEWIS": { "Education": "BSC-Computer Science-2017", "Experience": "4.5years Integration Engineer" },
    "Claw hammer": { "Weight": { "value": 16, "unit": "oz" } }
  }`;

  it('reads the shape in the plan, with units', () => {
    const [che, hammer] = parseImport(planExample);
    expect(che!.attributes).toHaveLength(2);
    expect(hammer!.attributes[0]).toEqual({ key: 'Weight', type: 'number', value: 16, unit: 'oz' });
  });

  it('accepts single quotes and missing outer braces', () => {
    expect(parseImport(`'Jazz': {'Origin': 'New Orleans'},`)[0]!.name).toBe('Jazz');
  });

  it('keeps apostrophes inside values', () => {
    expect(parseImport(`{"Jazz": {"Motto": "Don't stop"}}`)[0]!.attributes[0]).toMatchObject({ value: "Don't stop" });
    expect(parseImport(`{'Jazz': {'Motto': 'Don\\'t stop'}}`)[0]!.attributes[0]).toMatchObject({ value: "Don't stop" });
  });

  it('survives a round trip', () => {
    const first = parseImport(planExample);
    expect(parseImport(toExport(first))).toEqual(first);
  });

  it.each([
    ['not JSON', '{oops'],
    ['an array', '[1]'],
    ['a yes/no value', '{"A": {"b": true}}'],
    ['the same entity twice in different case', '{"A": {}, "a": {}}'],
    ['the same attribute twice in different case', '{"A": {"b": 1, "B": 2}}'],
  ])('rejects %s', (_, source) => {
    expect(() => parseImport(source)).toThrow();
  });
});

describe('averages', () => {
  it('averages numbers that share a unit', () => {
    expect(average([num(10, '/10'), num(9, '/10'), num(2, '/10')])).toBe('7/10');
    expect(average([num(1, 'kg'), num(2, 'kg'), undefined])).toBe('1.5 kg');
  });
  it('skips mixed units', () => expect(average([num(1, 'kg'), num(16, 'oz')])).toBe(''));
  it('ignores text when two numbers remain', () => expect(average([num(2), txt('lots'), num(4)])).toBe('3'));
  it('needs more than one number', () => {
    expect(average([num(5), txt('a'), undefined])).toBe('');
    expect(average([num(5)])).toBe('');
  });
  it('matches attribute names ignoring case', () => {
    const rows = compare([
      { attributes: [{ key: 'Weight', type: 'number', value: 2 }] },
      { attributes: [{ key: 'weight', type: 'number', value: 4 }] },
    ]);
    expect(rows).toMatchObject([{ name: 'Weight', average: '3' }]);
  });
});

describe('entity validation', () => {
  const base = { name: 'A', isPrivatePerson: false };
  it('rejects a repeated attribute name ignoring case', () => {
    const attributes = [{ key: 'Skill', type: 'text', value: 'a' }, { key: 'skill', type: 'text', value: 'b' }];
    expect(entitySchema.safeParse({ ...base, attributes }).success).toBe(false);
  });
  it('rejects empty names and non-numbers', () => {
    expect(entitySchema.safeParse({ ...base, name: '  ', attributes: [] }).success).toBe(false);
    expect(entitySchema.safeParse({ ...base, attributes: [{ key: 'n', type: 'number', value: Infinity }] }).success).toBe(false);
  });
});
