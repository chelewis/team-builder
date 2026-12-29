import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { Face } from '@/components/Face';
import { db } from '@/db/client';
import { HIDDEN_HEADLINE } from '@/lib/share/redact';
import { publicShare } from '@/server/shares';

export const dynamic = 'force-dynamic';

const font = (file: string) => readFile(join(process.cwd(), 'assets', file));

/** The link preview picture, drawn from the same stored payload as the page. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const payload = await publicShare(db(), (await params).slug);
  if (!payload) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const [heading, body] = await Promise.all([font('lilita-one.ttf'), font('rubik.ttf')]);
  const title = payload.best.name.slice(0, 90);

  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', background: '#cf3420', color: '#fff', padding: '48px 56px 0', fontFamily: 'Rubik' }}>
        <div style={{ display: 'flex', fontSize: 30 }}>{payload.teamName.slice(0, 60)}{payload.best.name === HIDDEN_HEADLINE ? '' : ' is best at'}</div>
        <div style={{ display: 'flex', fontFamily: 'Lilita One', fontSize: title.length > 45 ? 58 : 72, lineHeight: 1.1, marginTop: 12 }}>{title}</div>
        <div style={{ display: 'flex', flex: 1, alignItems: 'flex-end', justifyContent: 'center', gap: 18, borderBottom: '14px solid #2a0f12' }}>
          {payload.members.map((m) => (
            <div key={m.name} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 165 }}>
              <div style={{ display: 'flex', width: 140, height: 185 }}>
                <Face name={m.name} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', width: '100%', background: '#fff', color: '#2a0f12', fontSize: 17, padding: '8px 6px', borderRadius: '10px 10px 0 0', textAlign: 'center' }}>
                {m.name.length > 24 ? `${m.name.slice(0, 23)}…` : m.name}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', height: 52, alignItems: 'center', fontSize: 24 }}>Team builder · build your own</div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Lilita One', data: heading, weight: 400 },
        { name: 'Rubik', data: body, weight: 400 },
      ],
      // The default would cache for a year, and a turned-off link must stop working.
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
