/**
 * Milestone 1: runs the analysis on the eval teams and writes a report to read.
 *
 *   npm run eval                      all teams
 *   npm run eval -- mixed sparse      teams whose id contains one of these words
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import OpenAI from 'openai';
import { teams, type EvalTeam } from '../eval/teams';
import { analyzeTeam, openaiClient, type AnalysisRecord } from '../src/lib/analysis/analyze';
import { PROMPT_VERSION } from '../src/lib/analysis/prompt';
import type { Evidence } from '../src/lib/analysis/schema';

try {
  process.loadEnvFile();
} catch {
  // No .env file: use the environment as it is.
}

const filters = process.argv.slice(2);
const chosen = teams.filter((t) => !filters.length || filters.some((f) => t.id.includes(f)));
const client = openaiClient(new OpenAI());

type Outcome = { team: EvalTeam; record?: AnalysisRecord; error?: string; seconds: number };

async function run(team: EvalTeam): Promise<Outcome> {
  const start = Date.now();
  const seconds = () => Math.round((Date.now() - start) / 1000);
  try {
    const record = await analyzeTeam(
      { members: team.members, useGeneralKnowledge: team.useGeneralKnowledge ?? true, context: team.context },
      { client },
    );
    console.log(`ok    ${team.id} (${seconds()}s)`);
    return { team, record, seconds: seconds() };
  } catch (e) {
    const detail = (e as { detail?: string }).detail;
    const error = `${(e as Error).message}${detail ? ` (${detail})` : ''}`;
    console.log(`FAIL  ${team.id}: ${error}`);
    return { team, error, seconds: seconds() };
  }
}

const outcomes: Outcome[] = [];
for (let i = 0; i < chosen.length; i += 4) {
  outcomes.push(...(await Promise.all(chosen.slice(i, i + 4).map(run))));
}

const cites = (list: Evidence[]) =>
  list.length ? list.map((c) => `\`${c.entity}: ${c.attribute}\``).join(' ') : '_whole team_';

function section({ team, record, error, seconds }: Outcome): string {
  const members = team.members.map((x) => {
    const attrs = x.attributes
      .map((a) => `${a.key}: ${a.value}${a.type === 'number' && a.unit ? ` ${a.unit}` : ''}`)
      .join('; ');
    return `- **${x.name}**${x.isPrivatePerson ? ' (private)' : ''} ${attrs || '_no attributes_'}`;
  });
  const head = `## ${team.title} \`${team.id}\`\n\n${members.join('\n')}\n\nGeneral knowledge: ${team.useGeneralKnowledge ?? true ? 'on' : 'off'}${team.context ? `\n\nContext: ${team.context}` : ''}\n`;
  if (!record) return `${head}\n**Failed:** ${error}\n`;
  const r = record.result;
  const points = (list: typeof r.strengths) => list.map((f) => `- ${f.point} ${cites(f.evidence)}`).join('\n');
  return `${head}
### Best at: ${r.best.name}
${r.best.why} ${cites(r.best.evidence)}

**Also good at**
${r.runnersUp.map((d) => `- ${d.name}: ${d.why}`).join('\n')}

**Worst at:** ${r.worst.name}. ${r.worst.why}

**Strengths**
${points(r.strengths)}

**Weaknesses**
${points(r.weaknesses)}

**Roles**
${r.roles.map((x) => `- ${x.entity}: ${x.role}`).join('\n')}

**Improve**
${r.improvements.map((x) => `- ${x}`).join('\n')}

**Missing member:** ${r.missing.name}. ${r.missing.why}

_${record.model}, ${seconds}s, attempts: ${record.attempts}, citations removed: ${record.removedCitations.length ? cites(record.removedCitations) : 'none'}_

Specific? [ ] yes [ ] no  ·  True to the data? [ ] yes [ ] no
`;
}

const ok = outcomes.filter((o) => o.record);
const sum = (f: (r: AnalysisRecord) => number) => ok.reduce((s, o) => s + f(o.record!), 0);
const report = `# Analysis quality report

${new Date().toISOString()} · prompt ${PROMPT_VERSION} · ${ok.length}/${outcomes.length} succeeded
Tokens: ${sum((r) => r.usage.inputTokens)} in, ${sum((r) => r.usage.outputTokens)} out · citations removed: ${sum((r) => r.removedCitations.length)}

${outcomes.map(section).join('\n---\n\n')}`;

mkdirSync('eval/results', { recursive: true });
writeFileSync('eval/results/report.md', report);
console.log(`\n${ok.length}/${outcomes.length} succeeded. Report: eval/results/report.md`);
process.exitCode = ok.length === outcomes.length ? 0 : 1;
