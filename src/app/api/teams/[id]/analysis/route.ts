import { analyzeSchema } from '@/lib/validation';
import { aiClient } from '@/server/ai-client';
import { analyzeAndSave } from '@/server/analyses';
import { body, clientIp, uuid, write } from '@/server/http';
import { hashIp } from '@/server/quota';

export const maxDuration = 180;

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, session }) => {
    const teamId = uuid((await params).id);
    const options = await body(request, analyzeSchema);
    return analyzeAndSave(db, { ...session, ipHash: hashIp(clientIp(request)) }, { teamId, ...options }, aiClient);
  });
}
