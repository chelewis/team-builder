export const LIMITS = {
  name: 80,
  teamName: 60,
  teamContext: 300,
  attributeKey: 60,
  textValue: 400,
  unit: 16,
  attributesPerEntity: 50,
  entitiesPerUser: 300,
  teamsPerUser: 50,
  membersPerTeam: 6,
  importChars: 200_000,
  /** How much team data one analysis may send, which bounds what it can cost. */
  analysisChars: 20_000,
  resumeChars: 40_000,
  resumeMinChars: 80,
  sharesPerUser: 50,
} as const;
