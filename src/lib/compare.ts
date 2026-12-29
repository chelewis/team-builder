import type { Attribute } from './types';

export const show = (a: Attribute) =>
  a.type === 'number' ? `${a.value}${a.unit ? (a.unit.startsWith('/') ? '' : ' ') + a.unit : ''}` : a.value;

/** Averages only when two or more members have a number under this name, all in the same unit. */
export function average(cells: (Attribute | undefined)[]): string {
  const numbers = cells.filter((a) => a?.type === 'number') as Extract<Attribute, { type: 'number' }>[];
  if (numbers.length < 2) return '';
  const unit = numbers[0]!.unit ?? '';
  if (numbers.some((a) => (a.unit ?? '') !== unit)) return '';
  const mean = numbers.reduce((sum, a) => sum + a.value, 0) / numbers.length;
  return show({ key: '', type: 'number', value: Number(mean.toFixed(1)), unit });
}

/** One row per attribute name, ignoring case; the most shared rows come first. */
export function compare(members: { attributes: Attribute[] }[]) {
  const names = new Map<string, string>();
  for (const m of members) for (const a of m.attributes) {
    const k = a.key.toLowerCase();
    if (!names.has(k)) names.set(k, a.key);
  }
  return [...names]
    .map(([k, name]) => {
      const cells = members.map((m) => m.attributes.find((a) => a.key.toLowerCase() === k));
      return { name, cells, average: average(cells) };
    })
    .sort((a, b) => b.cells.filter(Boolean).length - a.cells.filter(Boolean).length);
}
