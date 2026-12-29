import * as z from 'zod/v4';

const text = z.string().trim().min(1);
const evidence = z.object({ entity: text, attribute: text });
const domain = z.object({ name: text, why: text });
const finding = z.object({ point: text, evidence: z.array(evidence) });

export const AnalysisSchema = z.object({
  best: z.object({ name: text, why: text, evidence: z.array(evidence) }),
  runnersUp: z.array(domain).min(2).max(2),
  worst: domain,
  strengths: z.array(finding).min(2).max(3),
  weaknesses: z.array(finding).min(2).max(3),
  improvements: z.array(text).min(2).max(3),
  missing: domain,
  roles: z.array(z.object({ entity: text, role: text })),
});

export type Analysis = z.infer<typeof AnalysisSchema>;
export type Evidence = z.infer<typeof evidence>;
