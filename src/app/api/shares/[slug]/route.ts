import { write } from '@/server/http';
import { revokeShare } from '@/server/shares';

export function DELETE(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return write(request, async ({ db, userId }) => revokeShare(db, userId, (await params).slug));
}
