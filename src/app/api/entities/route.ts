import { entitySchema } from '@/lib/validation';
import { createEntity } from '@/server/entities';
import { body, write } from '@/server/http';

export function POST(request: Request) {
  return write(request, async ({ db, userId }) => ({ id: await createEntity(db, userId, await body(request, entitySchema)) }));
}
