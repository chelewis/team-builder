export type Attribute =
  | { key: string; type: 'text'; value: string }
  | { key: string; type: 'number'; value: number; unit?: string };

export type Member = {
  name: string;
  /** General knowledge is never used about a private person. */
  isPrivatePerson: boolean;
  attributes: Attribute[];
};

export type AnalysisInput = {
  members: Member[];
  useGeneralKnowledge: boolean;
  /** The situation to judge the team in, if the user gave one. */
  context?: string;
};
