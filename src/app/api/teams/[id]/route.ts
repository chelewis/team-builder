import { teamNameSchema } from '@/lib/validation';
import { body, uuid, write } from '@/server/http';
import { deleteTeam, renameTeam } from '@/server/teams';

type Params = { params: Promise<{ id: string }> };

export function PATCH(request: Request, { params }: Params) {
  return write(request, async ({ db, userId }) =>
    renameTeam(db, userId, uuid((await params).id), (await body(request, teamNameSchema)).name),
  );
}

export function DELETE(request: Request, { params }: Params) {
  return write(request, async ({ db, userId }) => deleteTeam(db, userId, uuid((await params).id)));
}
