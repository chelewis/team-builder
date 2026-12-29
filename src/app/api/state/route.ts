import { cookies } from 'next/headers';
import { db } from '@/db/client';
import { listEntities } from '@/server/entities';
import { assertSameOrigin, handle, json, SESSION_COOKIE } from '@/server/http';
import { createGuest, findUser, SESSION_DAYS } from '@/server/sessions';
import { listTeams } from '@/server/teams';

/** Everything the page shows. A visitor without a session becomes a guest here. */
export function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const jar = await cookies();
    let userId = await findUser(db(), jar.get(SESSION_COOKIE)?.value);
    if (!userId) {
      const guest = await createGuest(db());
      userId = guest.userId;
      jar.set(SESSION_COOKIE, guest.token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' && !process.env.INSECURE_COOKIES,
        path: '/',
        maxAge: SESSION_DAYS * 86_400,
      });
    }
    return json({ entities: await listEntities(db(), userId), teams: await listTeams(db(), userId) });
  });
}
