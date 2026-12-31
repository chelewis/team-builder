/** A written sample shown for the untouched starter team, so a new visitor sees what they'll get. */
import { inputHash } from '../lib/analysis/hash';
import type { AnalysisDto } from '../lib/api-types';
import type { AnalysisInput } from '../lib/types';
import { SAMPLES } from './samples';

const starter = inputHash({ members: SAMPLES, useGeneralKnowledge: true });
const cite = (entity: string, attribute: string) => ({ entity, attribute });

const EXAMPLE: AnalysisDto = {
  example: true,
  useGeneralKnowledge: true,
  context: '',
  outOfDate: false,
  previousBest: null,
  result: {
    best: {
      name: 'Rescuing a stage build the night before',
      why: 'One takes command, one hits things, and one stays calm when the plan falls apart.',
      evidence: [cite('Napoleon', 'Experience'), cite('Claw hammer', 'Skill'), cite('Jazz', 'Method')],
    },
    runnersUp: [
      { name: 'Renovating a nightclub on a deadline', why: 'Tools, music and someone to shout orders.' },
      { name: 'Running a pop-up concert', why: 'The stage gets built and the band never loses its place.' },
    ],
    worst: { name: 'Quiet diplomacy', why: 'Two members score 9 or higher for stubbornness.' },
    strengths: [
      { point: 'Can give orders and still improvise when they fail.', evidence: [cite('Napoleon', 'Experience'), cite('Jazz', 'Method')] },
      { point: 'Nobody here is afraid of a fight or a nail.', evidence: [cite('Napoleon', 'Experience'), cite('Claw hammer', 'Skill')] },
    ],
    weaknesses: [
      { point: 'Nobody knows when to stop.', evidence: [cite('Napoleon', 'Known flaw'), cite('Claw hammer', 'Stubbornness')] },
      { point: 'No one is responsible for budget or supplies.', evidence: [] },
    ],
    improvements: ['Give Jazz a veto over Napoleon’s plans.', 'Agree on what “finished” means before starting.'],
    missing: { name: 'A spirit level', why: 'Balanced, honest and immune to speeches.' },
    roles: [
      { entity: 'Napoleon', role: 'Commander, supervised' },
      { entity: 'Claw hammer', role: 'Final argument' },
      { entity: 'Jazz', role: 'Plan B' },
    ],
  },
};

export const exampleFor = (input: AnalysisInput): AnalysisDto | null => (inputHash(input) === starter ? EXAMPLE : null);
