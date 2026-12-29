import type OpenAI from 'openai';
import { AiError, modelName, structuredCall, type ModelClient } from '../ai/structured';
import { LIMITS } from '../limits';
import { yearsOfExperience } from './experience';
import { buildResumePrompt } from './prompt';
import { ResumeSchema, type ResumeReply } from './schema';
import { hasContact, isProtected, redact } from './scrub';

/** An attribute offered for review, with where it came from. */
export type Suggestion = {
  key: string;
  type: 'text' | 'number';
  value: string;
  unit: string;
  note: string;
  /** The user should check this one. */
  warn: boolean;
};

export type ResumeResult = { name: string; attributes: Suggestion[] };

export const YEARS = 'Years of experience';

const flat = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const clip = (s: string, max: number) => s.trim().slice(0, max).trim();

/** Turns the model's reply into what the form shows. `text` is what the model was sent. */
export function toSuggestions(reply: ResumeReply, text: string, now: Date): ResumeResult {
  const body = flat(text);
  const seen = new Set<string>();
  const attributes: Suggestion[] = [];
  const add = (s: Suggestion) => {
    if (seen.has(s.key.toLowerCase())) return;
    seen.add(s.key.toLowerCase());
    attributes.push(s);
  };

  for (const a of reply.attributes.slice(0, 12)) {
    const key = clip(a.name, LIMITS.attributeKey);
    const value = clip(a.value, LIMITS.textValue);
    const unit = clip(a.unit, LIMITS.unit);
    // The model's own arithmetic is never used.
    if (!key || !value || /years?.*experience|experience.*years?/i.test(key)) continue;
    if (isProtected(key) || [key, value, unit].some((s) => hasContact(s) || s.includes('[removed]'))) continue;
    const number = a.type === 'number' && Number.isFinite(Number(value));
    const quote = clip(redact(a.quote).replace(/\s+/g, ' '), 140);
    const found = flat(a.quote).length > 2 && body.includes(flat(a.quote));
    add({
      key,
      type: number ? 'number' : 'text',
      value,
      unit: number ? unit : '',
      note: found ? `From the resume: “${quote}”` : 'This wording wasn’t found in the resume. Check it.',
      warn: !found,
    });
  }

  const years = yearsOfExperience(reply.jobs, now);
  if (years !== null)
    add({ key: YEARS, type: 'number', value: String(years), unit: 'years', note: 'Calculated from the job dates. Check it.', warn: true });

  const name = clip(reply.name, LIMITS.name);
  return { name: hasContact(name) || name.includes('[removed]') ? '' : name, attributes };
}

type Options = { client: ModelClient; knownNames: string[]; model?: string; now?: Date };

/** Nothing here stores or logs the resume's text. */
export async function readResume(text: string, options: Options) {
  // Contact details are taken out before the text is sent anywhere.
  const safe = redact(text);
  const { system, user } = buildResumePrompt(safe, options.knownNames);
  const { value, usage } = await structuredCall({
    client: options.client,
    model: options.model ?? modelName(),
    effort: (process.env.OPENAI_RESUME_EFFORT as OpenAI.ReasoningEffort) || 'low',
    system,
    user,
    schema: ResumeSchema,
    schemaName: 'resume',
    accept: (reply) => reply,
    messages: {
      refused: 'That file couldn’t be read. Add the details by hand instead.',
      invalid: 'The resume didn’t come back properly. Try again.',
    },
  });
  const notResume = () => new AiError('bad_input', 'That doesn’t look like a resume.', undefined, usage);
  if (!value.isResume) throw notResume();
  const result = toSuggestions(value, safe, options.now ?? new Date());
  if (!result.attributes.length) throw new AiError('bad_input', 'No useful details were found in that resume.', undefined, usage);
  return { result, usage };
}
