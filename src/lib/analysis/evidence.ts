import type { AnalysisInput } from '../types';
import { GENERAL_KNOWLEDGE } from './prompt';
import type { Analysis, Evidence } from './schema';

const norm = (s: string) => s.trim().toLowerCase();

/** Drops citations that don't match real data, and restores exact names on the rest. */
export function filterEvidence(analysis: Analysis, input: AnalysisInput) {
  const members = new Map(input.members.map((m) => [norm(m.name), m]));
  const removed: Evidence[] = [];

  const clean = (list: Evidence[]): Evidence[] => {
    const seen = new Set<string>();
    return list.flatMap((cite) => {
      const member = members.get(norm(cite.entity));
      let attribute: string | undefined;
      if (member && norm(cite.attribute) === GENERAL_KNOWLEDGE) {
        if (input.useGeneralKnowledge && !member.isPrivatePerson) attribute = GENERAL_KNOWLEDGE;
      }
      // A real attribute called "general knowledge" still counts.
      attribute ??= member?.attributes.find((a) => norm(a.key) === norm(cite.attribute))?.key;
      if (!member || !attribute) {
        removed.push(cite);
        return [];
      }
      const id = JSON.stringify([member.name, attribute]);
      if (seen.has(id)) return [];
      seen.add(id);
      return [{ entity: member.name, attribute }];
    });
  };

  const findings = (list: Analysis['strengths']) =>
    list.map((f) => ({ ...f, evidence: clean(f.evidence) }));

  return {
    analysis: {
      ...analysis,
      best: { ...analysis.best, evidence: clean(analysis.best.evidence) },
      strengths: findings(analysis.strengths),
      weaknesses: findings(analysis.weaknesses),
    } satisfies Analysis,
    removed,
  };
}

/** Exactly one role for each member, under the member's real name. Null if that isn't possible. */
export function matchRoles(roles: Analysis['roles'], input: AnalysisInput): Analysis['roles'] | null {
  const matched = input.members.map((m) => {
    const role = roles.find((r) => norm(r.entity) === norm(m.name));
    return role && { entity: m.name, role: role.role };
  });
  return matched.every((r) => r !== undefined) ? matched : null;
}
