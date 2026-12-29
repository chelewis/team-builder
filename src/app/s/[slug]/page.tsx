import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ShareView } from '@/components/ShareView';
import { db } from '@/db/client';
import { HIDDEN_HEADLINE } from '@/lib/share/redact';
import { publicShare } from '@/server/shares';

// Never cached, so that turning a link off takes effect at once.
export const dynamic = 'force-dynamic';

const load = cache((slug: string) => publicShare(db(), slug));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const payload = await load(slug);
  if (!payload) return { title: 'Link not available', robots: { index: false } };
  const request = await headers();
  // Set SITE_URL in production; the request's own host is the fallback.
  const origin =
    process.env.SITE_URL ||
    `${request.get('x-forwarded-proto') ?? 'http'}://${request.get('x-forwarded-host') ?? request.get('host')}`;
  const title =
    payload.best.name === HIDDEN_HEADLINE ? HIDDEN_HEADLINE : `${payload.teamName}: best at ${payload.best.name}`;
  const description = payload.best.why || 'See what this team is best at, then build your own.';
  const image = { url: `${origin}/s/${slug}/image`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    // Shared by link, not meant to be found by search.
    robots: { index: false, follow: false },
    openGraph: { title, description, images: [image], type: 'website' },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}

export default async function SharePage({ params }: Props) {
  const payload = await load((await params).slug);
  if (!payload) notFound();
  return (
    <main>
      <header className="band share-head">
        <h1>Team builder</h1>
        <Link className="button-link" href="/">Build your own</Link>
      </header>
      <ShareView payload={payload} />
      <footer className="band soft">
        <Link className="button-link" href="/">Build your own</Link>
      </footer>
    </main>
  );
}
