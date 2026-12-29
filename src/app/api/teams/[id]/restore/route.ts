import { uuid, write } from '@/server/http';
import { restoreTeam } from '@/server/teams';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, userId }) => restoreTeam(db, userId, uuid((await params).id)));
}
