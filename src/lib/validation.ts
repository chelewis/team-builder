import * as z from 'zod';
import { LIMITS } from './limits';

const trimmed = (max: number, what: string) =>
  z.string().trim().min(1, `${what} can’t be empty.`).max(max, `${what} can be at most ${max} characters.`);

const key = trimmed(LIMITS.attributeKey, 'An attribute name');

export const attributeSchema = z.discriminatedUnion('type', [
  z.object({ key, type: z.literal('text'), value: trimmed(LIMITS.textValue, 'A text value') }),
  z.object({
    key,
    type: z.literal('number'),
    value: z.number({ error: 'A number value must be a number.' }),
    unit: z.string().trim().max(LIMITS.unit, `A unit can be at most ${LIMITS.unit} characters.`).optional(),
  }),
]);

export const entitySchema = z.object({
  name: trimmed(LIMITS.name, 'A name'),
  isPrivatePerson: z.boolean(),
  attributes: z
    .array(attributeSchema)
    .max(LIMITS.attributesPerEntity, `An entity can have at most ${LIMITS.attributesPerEntity} attributes.`)
    .superRefine((list, ctx) => {
      const seen = new Set<string>();
      for (const a of list) {
        const k = a.key.toLowerCase();
        if (seen.has(k)) ctx.addIssue({ code: 'custom', message: `“${a.key}” is there twice.` });
        seen.add(k);
      }
    }),
});

export type EntityInput = z.infer<typeof entitySchema>;

export const teamUpdateSchema = z.object({
  name: trimmed(LIMITS.teamName, 'A team name').optional(),
  // An empty context removes it.
  context: z.string().trim().max(LIMITS.teamContext, `A context can be at most ${LIMITS.teamContext} characters.`).optional(),
});
export const teamNameSchema = z.object({ name: trimmed(LIMITS.teamName, 'A team name') });
export const analyzeSchema = z.object({ useGeneralKnowledge: z.boolean(), fresh: z.boolean() });
export const resumeSchema = z.object({
  text: z
    .string()
    .max(LIMITS.resumeChars, 'That resume is too long.')
    .refine((s) => s.replace(/\s/g, '').length >= LIMITS.resumeMinChars, 'There isn’t enough text to read.'),
});
const visibleNames = z.array(z.string().max(LIMITS.name)).max(LIMITS.membersPerTeam);
export const previewSchema = z.object({ visible: visibleNames.optional() });
export const shareSchema = z.object({ analysisId: z.uuid(), visible: visibleNames });
export const memberSchema = z.object({ entityId: z.uuid() });
export const importSchema = z.object({ json: z.string().max(LIMITS.importChars, 'That’s too much to import at once.') });
