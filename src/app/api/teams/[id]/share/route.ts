import { shareSchema } from '@/lib/validation';
import { body, uuid, write } from '@/server/http';
import { createShare } from '@/server/shares';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, userId }) => {
    const teamId = uuid((await params).id);
    const { analysisId, visible } = await body(request, shareSchema);
    return createShare(db, userId, teamId, analysisId, visible);
  });
}
