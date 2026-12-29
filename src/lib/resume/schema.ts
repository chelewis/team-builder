import * as z from 'zod/v4';

// One flat object, because the API doesn't allow a choice of shapes at the top level.
export const ResumeSchema = z.object({
  isResume: z.boolean(),
  name: z.string(),
  attributes: z.array(
    z.object({ name: z.string(), type: z.enum(['text', 'number']), value: z.string(), unit: z.string(), quote: z.string() }),
  ),
  jobs: z.array(z.object({ title: z.string(), start: z.string(), end: z.string().nullable() })),
});

export type ResumeReply = z.infer<typeof ResumeSchema>;
