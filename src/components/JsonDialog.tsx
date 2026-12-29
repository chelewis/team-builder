'use client';
import { useRef, useState, type FormEvent } from 'react';
import { Modal } from './Modal';

type Props = { initial: string; onImport: (json: string) => Promise<void>; onClose: () => void; onCopied: () => void };

export function JsonDialog({ initial, onImport, onClose, onCopied }: Props) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onImport(text);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      onCopied();
    } catch {
      area.current?.select();
      setError('Copy was blocked. The text is selected, so copy it yourself.');
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: 'team-builder.json' });
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Modal labelledBy="json-title" onClose={onClose}>
      <form onSubmit={submit}>
        <h2 id="json-title">Import or export JSON</h2>
        <p className="mut">
          Quoted values become text and bare numbers become numbers. For a unit, use {'{"value": 16, "unit": "oz"}'}. An entity
          with the same name is replaced.
        </p>
        <textarea ref={area} value={text} onChange={(e) => setText(e.target.value)} aria-label="Entities as JSON" spellCheck={false} />
        <p className="err" role="alert">{error}</p>
        <div className="row">
          <button className="main" disabled={busy}>{busy ? 'Importing…' : 'Import'}</button>
          <button type="button" onClick={copy}>Copy</button>
          <button type="button" onClick={download}>Download</button>
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </form>
    </Modal>
  );
}
