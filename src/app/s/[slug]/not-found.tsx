import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="band">
      <h1>This link isn’t available</h1>
      <p>It may have been turned off by its owner.</p>
      <p>
        <Link className="button-link" href="/">Build your own team</Link>
      </p>
    </main>
  );
}
