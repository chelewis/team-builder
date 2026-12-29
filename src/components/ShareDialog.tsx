'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SharePreview } from '@/server/shares';
import { api } from './api';
import { Modal } from './Modal';
import { ShareView } from './ShareView';

const link = (slug: string) => `${window.location.origin}/s/${slug}`;

export function ShareDialog({ teamId, onClose }: { teamId: string; onClose: () => void }) {
  const [preview, setPreview] = useState<SharePreview | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const started = useRef(false);

  const load = useCallback(
    async (visible?: string[]) => {
      setBusy(true);
      try {
        setPreview(await api<SharePreview>('POST', `teams/${teamId}/share/preview`, { visible }));
        setError('');
      } catch (e) {
        setError((e as Error).message);
        setPreview(null);
      } finally {
        setBusy(false);
      }
    },
    [teamId],
  );
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, [load]);

  const visible = () => preview!.members.filter((m) => m.visible).map((m) => m.name);

  async function change(work: () => Promise<string>) {
    setBusy(true);
    setMessage('');
    try {
      const done = await work();
      await load(visible());
      setMessage(done);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function copy(slug: string) {
    try {
      await navigator.clipboard.writeText(link(slug));
      setMessage('Link copied.');
    } catch {
      setMessage('Copy was blocked. Select the link and copy it yourself.');
    }
  }

  return (
    <Modal labelledBy="share-title" onClose={onClose}>
      <div className="share">
        <h2 id="share-title">Share this analysis</h2>
        <p className="mut">
          Anyone with the link can see the page below. Private people start hidden. Read the preview before making a link: the
          AI can describe someone without naming them.
        </p>
        {preview && (
          <>
            <fieldset disabled={busy}>
              <legend>Show by name</legend>
              {preview.members.map((m) => (
                <label className="check" key={m.name}>
                  <input
                    type="checkbox"
                    checked={m.visible}
                    onChange={(e) => {
                      const members = preview.members.map((x) => (x.name === m.name ? { ...x, visible: e.target.checked } : x));
                      // Tick at once; the preview follows when the server has rebuilt it.
                      setPreview({ ...preview, members });
                      setMessage('');
                      void load(members.filter((x) => x.visible).map((x) => x.name));
                    }}
                  />
                  {m.name}
                  {m.isPrivatePerson && <span className="mut">private person</span>}
                </label>
              ))}
            </fieldset>
            <div className="preview" role="region" aria-label="Preview" tabIndex={0}>
              <ShareView payload={preview.payload} />
            </div>
            <div className="row">
              <button
                className="main"
                disabled={busy}
                onClick={() =>
                  change(async () => {
                    await api('POST', `teams/${teamId}/share`, { analysisId: preview.analysisId, visible: visible() });
                    return 'Your link is live.';
                  })
                }
              >
                Create public link
              </button>
              <button onClick={onClose}>Close</button>
            </div>
            {preview.links.length > 0 && (
              <div>
                <h3>Live links</h3>
                <ul className="links">
                  {preview.links.map((l) => (
                    <li key={l.slug}>
                      <a href={`/s/${l.slug}`} target="_blank" rel="noreferrer">
                        {link(l.slug)}
                      </a>
                      <div className="row">
                        <button onClick={() => copy(l.slug)}>Copy</button>
                        <button
                          disabled={busy}
                          onClick={() =>
                            change(async () => {
                              await api('DELETE', `shares/${l.slug}`);
                              return 'Link turned off.';
                            })
                          }
                        >
                          Turn off
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {!preview && busy && <p>Building the preview…</p>}
        <p role="status" className="report">{message}</p>
        <p role="alert" className="err">{error}</p>
        {!preview && !busy && <button onClick={onClose}>Close</button>}
      </div>
    </Modal>
  );
}
