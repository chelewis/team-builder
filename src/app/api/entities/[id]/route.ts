import { entitySchema } from '@/lib/validation';
import { deleteEntity, updateEntity } from '@/server/entities';
import { body, uuid, write } from '@/server/http';

type Params = { params: Promise<{ id: string }> };

export function PUT(request: Request, { params }: Params) {
  return write(request, async ({ db, userId }) =>
    updateEntity(db, userId, uuid((await params).id), await body(request, entitySchema)),
  );
}

export function DELETE(request: Request, { params }: Params) {
  return write(request, async ({ db, userId }) => deleteEntity(db, userId, uuid((await params).id)));
}
