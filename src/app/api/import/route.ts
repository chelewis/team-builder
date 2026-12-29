import { importSchema } from '@/lib/validation';
import { importEntities } from '@/server/entities';
import { body, write } from '@/server/http';

export function POST(request: Request) {
  return write(request, async ({ db, userId }) => ({
    count: await importEntities(db, userId, (await body(request, importSchema)).json),
  }));
}
