import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { analyses, teams } from '../db/schema';
import {
  AnalysisError, analyzeTeam, MAX_ATTEMPTS, MAX_OUTPUT_TOKENS, modelName, type ModelClient, type Usage,
} from '../lib/analysis/analyze';
import { inputHash } from '../lib/analysis/hash';
import { buildPrompt, PROMPT_VERSION } from '../lib/analysis/prompt';
import type { AnalysisDto, EntityDto, TeamDto } from '../lib/api-types';
import { LIMITS } from '../lib/limits';
import type { AnalysisInput } from '../lib/types';
import { aiConfig } from './config';
import { listEntities } from './entities';
import { AppError, notFound } from './errors';
import { exampleFor } from './example';
import { reserve, settle, type Caller } from './quota';
import { listTeams } from './teams';

/** Built from the database, never from what the browser sends. */
function inputFor(memberIds: string[], entities: EntityDto[], useGeneralKnowledge: boolean): AnalysisInput {
  const byId = new Map(entities.map((e) => [e.id, e]));
  return {
    useGeneralKnowledge,
    members: memberIds.flatMap((id) => {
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
          outOfDate: inputHash(inputFor(team.memberIds, entities, latest.useGeneralKnowledge)) !== latest.inputHash,
          previousBest: previous?.result.best.name ?? null,
        }
      : exampleFor(inputFor(team.memberIds, entities, true));
    return { ...team, analysis };
  });
}

const cost = (u: Usage) => {
  const { inputPrice, outputPrice } = aiConfig();
  return (u.inputTokens * inputPrice + u.outputTokens * outputPrice) / 1_000_000;
};

/** The most one analysis could cost, erring high: two attempts, both using every output token. */
function worstCase(input: AnalysisInput) {
  const { system, user } = buildPrompt(input);
  const inputTokens = Math.ceil((system.length + user.length) / 2) + 1000;
  return cost({ inputTokens, outputTokens: MAX_OUTPUT_TOKENS }) * MAX_ATTEMPTS;
}

type Request = { teamId: string; useGeneralKnowledge: boolean; fresh: boolean };

export async function analyzeAndSave(db: Db, caller: Caller, request: Request, client: () => ModelClient) {
  const { userId } = caller;
  const team = (await listTeams(db, userId)).find((t) => t.id === request.teamId);
  if (!team) throw notFound();
  const input = inputFor(team.memberIds, await listEntities(db, userId), request.useGeneralKnowledge);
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
  const callId = await reserve(db, caller, worstCase(input));
  let record;
  try {
    record = await analyzeTeam(input, { client: modelClient, model });
  } catch (e) {
    if (!(e instanceof AnalysisError)) {
      // Unexpected: keep the booked cost, as the call may have been billed.
      await settle(db, callId, { costUsd: worstCase(input), counted: true });
      throw e;
    }
    const used = cost(e.usage);
    const unanswered = e.detail === 'no response';
    await settle(db, callId, {
      costUsd: unanswered ? worstCase(input) : used,
      // Someone isn't charged one of their analyses for the provider being down.
      counted: used > 0,
    });
    if (e.code !== 'refused') console.error('Analysis failed:', e.code, e.detail?.slice(0, 300));
    throw new AppError(e.code === 'refused' ? 422 : 502, e.message);
  }
  await settle(db, callId, { costUsd: cost(record.usage), counted: true });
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
