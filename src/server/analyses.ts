import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { analyses, teams } from '../db/schema';
import { analyzeTeam, type ModelClient } from '../lib/analysis/analyze';
import { modelName } from '../lib/ai/structured';
import { inputHash } from '../lib/analysis/hash';
import { buildPrompt, PROMPT_VERSION } from '../lib/analysis/prompt';
import type { AnalysisDto, EntityDto, TeamDto } from '../lib/api-types';
import { LIMITS } from '../lib/limits';
import type { AnalysisInput } from '../lib/types';
import { listEntities } from './entities';
import { AppError, notFound } from './errors';
import { exampleFor } from './example';
import { paidCall, worstCase } from './paid';
import type { Caller } from './quota';
import { listTeams } from './teams';

/** Built from the database, never from what the browser sends. */
function inputFor(team: Pick<TeamDto, 'memberIds' | 'context'>, entities: EntityDto[], useGeneralKnowledge: boolean): AnalysisInput {
  const byId = new Map(entities.map((e) => [e.id, e]));
  return {
    useGeneralKnowledge,
    ...(team.context ? { context: team.context } : {}),
    members: team.memberIds.flatMap((id) => {
      const e = byId.get(id);
      return e ? [{ name: e.name, isPrivatePerson: e.isPrivatePerson, attributes: e.attributes }] : [];
    }),
  };
}

export async function teamsWithAnalyses(db: Db, userId: string, entities: EntityDto[]): Promise<TeamDto[]> {
  const list = await listTeams(db, userId);
  if (!list.length) return [];
  const saved = await db
    .select()
    .from(analyses)
    .where(inArray(analyses.teamId, list.map((t) => t.id)))
    .orderBy(desc(analyses.createdAt));
  return list.map((team) => {
    const [latest, previous] = saved.filter((a) => a.teamId === team.id);
    const analysis: AnalysisDto | null = latest
      ? {
          result: latest.result,
          useGeneralKnowledge: latest.useGeneralKnowledge,
          context: latest.inputSnapshot.context ?? '',
          outOfDate: inputHash(inputFor(team, entities, latest.useGeneralKnowledge)) !== latest.inputHash,
          previousBest: previous?.result.best.name ?? null,
        }
      : exampleFor(inputFor(team, entities, true));
    return { ...team, analysis };
  });
}

type Request = { teamId: string; useGeneralKnowledge: boolean; fresh: boolean };

export async function analyzeAndSave(db: Db, caller: Caller, request: Request, client: () => ModelClient) {
  const { userId } = caller;
  const team = (await listTeams(db, userId)).find((t) => t.id === request.teamId);
  if (!team) throw notFound();
  const input = inputFor(team, await listEntities(db, userId), request.useGeneralKnowledge);
  if (input.members.length < 2) throw new AppError(400, 'Add at least two members.');
  if (buildPrompt(input).user.length > LIMITS.analysisChars)
    throw new AppError(400, 'This team has too much detail to analyze. Shorten or remove some attributes.');

  const model = modelName();
  const hash = inputHash(input);

  if (!request.fresh) {
    // Only this user's own results are ever reused.
    const [hit] = await db
      .select({ analysis: analyses })
      .from(analyses)
      .innerJoin(teams, eq(teams.id, analyses.teamId))
      .where(
        and(
          eq(teams.ownerId, userId),
          isNull(teams.deletedAt),
          eq(analyses.inputHash, hash),
          eq(analyses.promptVersion, PROMPT_VERSION),
          eq(analyses.model, model),
        ),
      )
      .orderBy(desc(analyses.createdAt))
      .limit(1);
    if (hit) {
      const [latest] = await db
        .select({ id: analyses.id })
        .from(analyses)
        .where(eq(analyses.teamId, team.id))
        .orderBy(desc(analyses.createdAt))
        .limit(1);
      // Make it this team's current result if it isn't already.
      if (latest?.id !== hit.analysis.id) {
        const { id: _id, createdAt: _createdAt, teamId: _teamId, ...copy } = hit.analysis;
        await db.insert(analyses).values({ ...copy, teamId: team.id });
      }
      return { reused: true };
    }
  }

  const modelClient = client();
  const record = await paidCall(db, caller, 'analysis', worstCase(buildPrompt(input)), () =>
    analyzeTeam(input, { client: modelClient, model }),
  );
  await db.insert(analyses).values({
    teamId: team.id,
    inputSnapshot: record.inputSnapshot,
    inputHash: record.inputHash,
    useGeneralKnowledge: input.useGeneralKnowledge,
    result: record.result,
    model,
    servedModel: record.model,
    promptVersion: record.promptVersion,
  });
  return { reused: false };
}
