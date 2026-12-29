import { restoreEntity } from '@/server/entities';
import { uuid, write } from '@/server/http';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, userId }) => restoreEntity(db, userId, uuid((await params).id)));
}
