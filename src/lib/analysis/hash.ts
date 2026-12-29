import { createHash } from 'node:crypto';
import type { AnalysisInput } from '../types';

const by = <T>(key: (x: T) => string) => (a: T, b: T) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);

/** The same team gives the same hash, whatever order members and attributes are in. */
export function inputHash({ members, useGeneralKnowledge }: AnalysisInput): string {
  const canonical = members
    .map((m) =>
      JSON.stringify([
        m.name,
        m.isPrivatePerson,
        [...m.attributes]
          .sort(by((a) => a.key))
          .map((a) => [a.key, a.type, a.value, a.type === 'number' ? (a.unit ?? '') : '']),
      ]),
    )
    .sort();
  return createHash('sha256').update(JSON.stringify([canonical, useGeneralKnowledge])).digest('hex');
}
