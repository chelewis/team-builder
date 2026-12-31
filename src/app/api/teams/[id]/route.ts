import { teamUpdateSchema } from '@/lib/validation';
import { body, uuid, write } from '@/server/http';
import { deleteTeam, updateTeam } from '@/server/teams';

type Params = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Params) {
  return write(request, async ({ db, userId }) =>
    updateTeam(db, userId, uuid((await params).id), await body(request, teamUpdateSchema)),
  );
}

export function DELETE(request: Request, { params }: Params) {
  return write(request, async ({ db, userId }) => deleteTeam(db, userId, uuid((await params).id)));
}
