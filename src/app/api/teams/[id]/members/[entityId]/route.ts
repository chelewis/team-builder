import { uuid, write } from '@/server/http';
import { removeMember } from '@/server/teams';

export function DELETE(request: Request, { params }: { params: Promise<{ id: string; entityId: string }> }) {
  return write(request, async ({ db, userId }) => {
    const { id, entityId } = await params;
    await removeMember(db, userId, uuid(id), uuid(entityId));
  });
}
