import { openaiClient } from '@/lib/analysis/analyze';
import { analyzeSchema } from '@/lib/validation';
import { analyzeAndSave } from '@/server/analyses';
import { AppError } from '@/server/errors';
import { body, clientIp, uuid, write } from '@/server/http';
import { hashIp } from '@/server/quota';
import OpenAI from 'openai';

export const maxDuration = 180;

function client() {
  if (!process.env.OPENAI_API_KEY) throw new AppError(503, 'Analysis isn’t set up on this server.');
  return openaiClient(new OpenAI({ timeout: 60_000, maxRetries: 1 }));
}

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, session }) => {
    const teamId = uuid((await params).id);
    const options = await body(request, analyzeSchema);
    return analyzeAndSave(db, { ...session, ipHash: hashIp(clientIp(request)) }, { teamId, ...options }, client);
  });
}
