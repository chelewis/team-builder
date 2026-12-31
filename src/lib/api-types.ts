import type { Analysis } from './analysis/schema';
import type { Attribute } from './types';

export type EntityDto = { id: string; name: string; isPrivatePerson: boolean; attributes: Attribute[] };
export type AnalysisDto = {
  result: Analysis;
  useGeneralKnowledge: boolean;
  /** The context this result was made with, or ''. */
  context: string;
  /** The team's data has changed since this was made. */
  outOfDate: boolean;
  previousBest: string | null;
  /** A written sample, not a real analysis. */
  example?: boolean;
};
export type TeamDto = { id: string; name: string; context: string; memberIds: string[]; analysis: AnalysisDto | null };
export type State = { entities: EntityDto[]; teams: TeamDto[]; analysesLeft: number };
