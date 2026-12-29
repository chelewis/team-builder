import JSON5 from 'json5';
import type { Attribute } from './types';
import { entitySchema, type EntityInput } from './validation';

export class ImportError extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Accepts single quotes, trailing commas and missing outer braces. */
function read(source: string): unknown {
  const s = source.trim().replace(/,\s*$/, '');
  for (const candidate of [s, `{${s}}`]) {
    try {
      return JSON5.parse(candidate);
    } catch {
      // Try the next form.
    }
  }
  throw new ImportError('That isn’t valid JSON. Check for missing quotes, commas or braces.');
}

function attribute(entity: string, key: string, v: unknown): Attribute {
  if (typeof v === 'number' && Number.isFinite(v)) return { key, type: 'number', value: v };
  if (typeof v === 'string') return { key, type: 'text', value: v };
  if (isObject(v) && typeof v.value === 'number' && Number.isFinite(v.value))
    return { key, type: 'number', value: v.value, unit: String(v.unit ?? '') };
  throw new ImportError(`“${key}” on “${entity}” must be text or a number.`);
}

/** `isPrivatePerson` isn't part of the format, so it is left for the caller to decide. */
export function parseImport(source: string): Omit<EntityInput, 'isPrivatePerson'>[] {
  const data = read(source);
  if (!isObject(data)) throw new ImportError('Use one object with entity names as its keys.');
  const seen = new Set<string>();
  return Object.entries(data).map(([name, attrs]) => {
    if (!isObject(attrs)) throw new ImportError(`“${name}” needs an object of attributes.`);
    const parsed = entitySchema.safeParse({
      name,
      isPrivatePerson: false,
      attributes: Object.entries(attrs).map(([k, v]) => attribute(name, k, v)),
    });
    if (!parsed.success) throw new ImportError(`“${name}”: ${parsed.error.issues[0]!.message}`);
    const lower = parsed.data.name.toLowerCase();
    if (seen.has(lower)) throw new ImportError(`“${parsed.data.name}” is there twice.`);
    seen.add(lower);
    return { name: parsed.data.name, attributes: parsed.data.attributes };
  });
}

export function toExport(entities: { name: string; attributes: Attribute[] }[]): string {
  return JSON.stringify(
    Object.fromEntries(
      entities.map((e) => [
        e.name,
        Object.fromEntries(
          e.attributes.map((a) => [a.key, a.type === 'number' && a.unit ? { value: a.value, unit: a.unit } : a.value]),
        ),
      ]),
    ),
    null,
    2,
  );
}
