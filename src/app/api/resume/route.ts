import { resumeSchema } from '@/lib/validation';
import { aiClient } from '@/server/ai-client';
import { body, clientIp, write } from '@/server/http';
import { hashIp } from '@/server/quota';
import { importResume } from '@/server/resume';

export const maxDuration = 180;

export function POST(request: Request) {
  return write(request, async ({ db, session }) => {
    const { text } = await body(request, resumeSchema);
    return importResume(db, { ...session, ipHash: hashIp(clientIp(request)) }, text, aiClient);
  });
}
