import { teamNameSchema } from '@/lib/validation';
import { body, write } from '@/server/http';
import { createTeam } from '@/server/teams';

export function POST(request: Request) {
  return write(request, async ({ db, userId }) => ({
    id: await createTeam(db, userId, (await body(request, teamNameSchema)).name),
  }));
}
