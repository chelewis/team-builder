import { memberSchema } from '@/lib/validation';
import { body, uuid, write } from '@/server/http';
import { addMember } from '@/server/teams';

export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return write(request, async ({ db, userId }) =>
    addMember(db, userId, uuid((await params).id), (await body(request, memberSchema)).entityId),
  );
}
