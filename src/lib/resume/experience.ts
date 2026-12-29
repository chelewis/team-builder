/** Years of paid work, calculated here rather than by the model. */
export type Job = { start: string; end: string | null };

/** Months since year 0, for "2019" or "2019-04". Null if it isn't a date. */
function month(text: string): { at: number; exact: boolean } | null {
  const m = /^(\d{4})(?:-(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const mm = m[2] === undefined ? 1 : Number(m[2]);
  return year >= 1950 && year <= 2100 && mm >= 1 && mm <= 12 ? { at: year * 12 + mm - 1, exact: m[2] !== undefined } : null;
}

/**
 * Overlapping jobs count once. `end: null` means the job is current.
 * Returns null when any job's dates are missing, as the total would be too low.
 */
export function yearsOfExperience(jobs: Job[], now: Date): number | null {
  const current = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
  const spans: [number, number][] = [];
  for (const job of jobs) {
    const start = month(job.start);
    const end = job.end === null ? null : month(job.end);
    if (!start || (job.end !== null && !end)) return null;
    // A named end month is worked in full. A bare year counts up to its start: 2018 to 2020 is two years.
    const until = Math.min(end ? end.at + (end.exact ? 1 : 0) : current, current);
    if (until > start.at) spans.push([start.at, until]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let covered = 0;
  for (const [from, to] of spans) {
    total += Math.max(0, to - Math.max(from, covered));
    covered = Math.max(covered, to);
  }
  return total ? Math.round((total / 12) * 10) / 10 : null;
}
