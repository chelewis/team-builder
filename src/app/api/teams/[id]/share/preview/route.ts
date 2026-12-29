import { previewSchema } from '@/lib/validation';
import { body, uuid, write } from '@/server/http';
import { previewShare } from '@/server/shares';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, userId }) =>
    previewShare(db, userId, uuid((await params).id), (await body(request, previewSchema)).visible),
  );
}
