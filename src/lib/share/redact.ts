/**
 * Decides what a public page may show. Anything that names a hidden member, cites
 * them, or repeats a distinctive word from their attributes is left out.
 *
 * It can't catch a description that uses none of those words, which is why the
 * owner always sees a preview before a link is made.
 */
import type { Analysis, Evidence } from '../analysis/schema';
import type { Member } from '../types';

export type PublicDomain = { name: string; why: string };
export type PublicFinding = { point: string; evidence: Evidence[] };

export type PublicPayload = {
  teamName: string;
  /** Missing on pages made before contexts existed. */
  context?: string;
  members: { name: string; hidden: boolean }[];
  best: { name: string; why: string; evidence: Evidence[] };
  runnersUp: PublicDomain[];
  worst: PublicDomain | null;
  strengths: PublicFinding[];
  weaknesses: PublicFinding[];
  improvements: string[];
  missing: PublicDomain | null;
  roles: { entity: string; role: string }[];
  /** Something was left out to protect a hidden member. */
  trimmed: boolean;
};

export const HIDDEN_HEADLINE = 'A team keeping a few secrets';

/** Words too ordinary to identify anyone. */
const COMMON = new Set(
  `about after again against also among another around because been before being below between both built busy came
  come could current does doing done down during each education experience every first from good great have having
  help helps here high into just keep keeps know known last like likes long made make makes many more most much
  must need never next none only other over part people person same should skill skills some still such take team
  than that their them then there these they thing things this those through time top under until very want well
  were what when where which while who will with within without work worked working would year years your role`
    .split(/\s+/),
);

const normal = (s: string) => s.normalize('NFKC').toLowerCase();
const words = (s: string) => s.normalize('NFKC').match(/[\p{L}\p{N}]+/gu) ?? [];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/** Matches a whole word; longer words also match with an ending ("engineer" in "engineering"). */
function pattern(term: string, stem: boolean): RegExp {
  const body = escape(normal(term));
  if (unspaced.test(term)) return new RegExp(body, 'u');
  const end = stem && term.length >= 5 ? '' : '(?![\\p{L}\\p{N}])';
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${end}`, 'u');
}

function patternsFor(hidden: Member[], visible: Member[]): RegExp[] {
  const out: RegExp[] = [];
  // Words the visible members also use don't point at anyone hidden.
  const shared = new Set(
    visible.flatMap((m) => [m.name, ...m.attributes.flatMap((a) => [a.key, String(a.value)])]).flatMap(words).map(normal),
  );
  for (const member of hidden) {
    out.push(pattern(member.name, false));
    for (const part of words(member.name)) if (part.length >= 2) out.push(pattern(part, false));
    for (const a of member.attributes) {
      for (const word of [...words(a.key), ...words(String(a.value))]) {
        const distinctive =
          (word.length >= 4 && !COMMON.has(normal(word))) || /^\p{Lu}{2,}$/u.test(word) || /^\d{2,}$/.test(word);
        if (distinctive && !shared.has(normal(word))) out.push(pattern(word, true));
      }
    }
  }
  return out;
}

type Input = { teamName: string; context?: string; members: Member[]; result: Analysis; visible: ReadonlySet<string> };

export function redactForPublic({ teamName, context, members, result, visible }: Input): PublicPayload {
  const hidden = members.filter((m) => !visible.has(m.name));
  const shown = members.filter((m) => visible.has(m.name));
  const patterns = patternsFor(hidden, shown);
  const hiddenNames = new Set(hidden.map((m) => normal(m.name)));
  let trimmed = false;

  const mentions = (text: string) => patterns.some((p) => p.test(normal(text)));
  const cites = (list: Evidence[]) => list.some((c) => hiddenNames.has(normal(c.entity)) || mentions(c.attribute));
  const keep = <T>(item: T, texts: string[], evidence: Evidence[] = []): T | null => {
    if (hidden.length && (texts.some(mentions) || cites(evidence))) {
      trimmed = true;
      return null;
    }
    return item;
  };
  const list = <T>(items: (T | null)[]) => items.filter((x): x is T => x !== null);
  const domain = (d: PublicDomain) => keep(d, [d.name, d.why]);

  let unnamed = 0;
  // A visible member whose own name gives a hidden one away is hidden too.
  const publicMembers = members.map((m) =>
    visible.has(m.name) && !(hidden.length && mentions(m.name))
      ? { name: m.name, hidden: false }
      : { name: `Private member ${++unnamed}`, hidden: true },
  );

  // The headline is judged on its own words; its explanation and citations are trimmed separately.
  const headline = keep(result.best.name, [result.best.name]);
  const why = keep(result.best.why, [result.best.why]) ?? '';
  const evidence = result.best.evidence.filter((c) => !hidden.length || !cites([c]));
  if (evidence.length !== result.best.evidence.length) trimmed = true;
  const best = headline === null ? { name: HIDDEN_HEADLINE, why: '', evidence: [] } : { name: headline, why, evidence };

  return {
    teamName: keep(teamName, [teamName]) ?? 'A team',
    context: context ? (keep(context, [context]) ?? '') : '',
    members: publicMembers,
    best,
    runnersUp: list(result.runnersUp.map(domain)),
    worst: domain(result.worst),
    strengths: list(result.strengths.map((f) => keep(f, [f.point], f.evidence))),
    weaknesses: list(result.weaknesses.map((f) => keep(f, [f.point], f.evidence))),
    improvements: list(result.improvements.map((x) => keep(x, [x]))),
    missing: domain(result.missing),
    roles: list(result.roles.map((r) => keep(r, [r.entity, r.role], [{ entity: r.entity, attribute: '' }]))),
    trimmed,
  };
}
