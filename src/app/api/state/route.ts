import { cookies } from 'next/headers';
import { db } from '@/db/client';
import { listEntities } from '@/server/entities';
import { assertSameOrigin, handle, json, SESSION_COOKIE } from '@/server/http';
import { teamsWithAnalyses } from '@/server/analyses';
import { analysesLeft } from '@/server/quota';
import { createGuest, findSession, SESSION_DAYS } from '@/server/sessions';

/** Everything the page shows. A visitor without a session becomes a guest here. */
export function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const jar = await cookies();
    let session = await findSession(db(), jar.get(SESSION_COOKIE)?.value);
    if (!session) {
      const guest = await createGuest(db());
      jar.set(SESSION_COOKIE, guest.token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' && !process.env.INSECURE_COOKIES,
        path: '/',
        maxAge: SESSION_DAYS * 86_400,
      });
      session = (await findSession(db(), guest.token))!;
    }
    const entities = await listEntities(db(), session.userId);
    return json({
      entities,
      teams: await teamsWithAnalyses(db(), session.userId, entities),
      analysesLeft: await analysesLeft(db(), session),
    });
  });
}
