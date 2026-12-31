'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EntityDto, State, TeamDto } from '@/lib/api-types';
import { compare, show } from '@/lib/compare';
import { toExport } from '@/lib/import-export';
import { LIMITS } from '@/lib/limits';
import { api, loadState } from './api';
import { EntityEditor } from './EntityEditor';
import { Face } from './Face';
import { JsonDialog } from './JsonDialog';
import { Results } from './Results';
import { ShareDialog } from './ShareDialog';

type Toast = { message: string; undo?: () => void };
const TEAM_KEY = 'team-builder.team';
const KNOW_KEY = 'team-builder.general-knowledge';

export function TeamBuilder() {
  const [state, setState] = useState<State | null>(null);
  const [teamId, setTeamId] = useState('');
  const [status, setStatus] = useState('Loading your work…');
  const [toast, setToast] = useState<Toast | null>(null);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ entity: EntityDto | null; resume?: File } | null>(null);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [useKnowledge, setKnowledge] = useState(true);
  const [sharing, setSharing] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ teamId: string; message: string } | null>(null);
  const started = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const notify = useCallback((message: string, undo?: () => void) => setToast({ message, undo }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  const choose = (id: string) => {
    setTeamId(id);
    localStorage.setItem(TEAM_KEY, id);
  };

  /** Loads everything, and makes sure there is always a team to work on. */
  const refresh = useCallback(async () => {
    let next = await loadState();
    if (!next.teams.length) {
      await api('POST', 'teams', { name: 'New team' });
      next = await loadState();
    }
    setState(next);
    return next;
  }, []);

  useEffect(() => {
    // The ref stops a second first load, which would create a second guest.
    if (started.current) return;
    started.current = true;
    queue.current = refresh().then(
      () => {
        setTeamId(localStorage.getItem(TEAM_KEY) ?? '');
        setKnowledge(localStorage.getItem(KNOW_KEY) !== 'off');
        setStatus('Saved');
      },
      (e: Error) => setStatus(e.message),
    );
  }, [refresh]);

  /** Changes run one at a time and are followed by a reload, so the page shows what was saved. */
  function run<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.current.then(async () => {
      setStatus('Saving…');
      try {
        const value = await work();
        await refresh();
        setStatus('Saved');
        return value;
      } catch (e) {
        await refresh().catch(() => {});
        setStatus('Not saved');
        throw e;
      }
    });
    queue.current = result.catch(() => {});
    return result;
  }
  const act = (work: () => Promise<unknown>) => void run(work).catch((e: Error) => notify(e.message));

  if (!state) {
    return (
      <main className="band board">
        <h1>Team builder</h1>
        <p role="status">{status}</p>
      </main>
    );
  }

  const team: TeamDto = state.teams.find((t) => t.id === teamId) ?? state.teams[0]!;
  const byId = new Map(state.entities.map((e) => [e.id, e]));
  const members = team.memberIds.flatMap((id) => byId.get(id) ?? []);
  const full = members.length >= LIMITS.membersPerTeam;
  const rows = compare(members);
  const needle = query.trim().toLowerCase();
  const shown = state.entities.filter(
    (e) => !needle || [e.name, ...e.attributes.flatMap((a) => [a.key, String(a.value)])].some((s) => s.toLowerCase().includes(needle)),
  );

  const analysis = team.analysis;
  const switched = !!analysis && !analysis.example && analysis.useGeneralKnowledge !== useKnowledge;
  const current = !!analysis && !analysis.example && !analysis.outOfDate && !switched;

  /** Runs outside the queue, so the team can still be edited while it works. */
  async function analyze(fresh: boolean) {
    const id = team.id;
    setAnalyzing(id);
    setFailure(null);
    try {
      await queue.current;
      await api('POST', `teams/${id}/analysis`, { useGeneralKnowledge: useKnowledge, fresh });
    } catch (e) {
      setFailure({ teamId: id, message: (e as Error).message });
    }
    await run(async () => {}).catch(() => {});
    setAnalyzing(null);
  }

  const addMember = (e: EntityDto) =>
    act(async () => {
      await api('POST', `teams/${team.id}/members`, { entityId: e.id });
      notify(`${e.name} joined the team`);
    });
  const removeMember = (e: EntityDto) => act(() => api('DELETE', `teams/${team.id}/members/${e.id}`));

  const newTeam = () =>
    act(async () => {
      const { id } = await api<{ id: string }>('POST', 'teams', { name: 'New team' });
      choose(id);
    });
  const deleteTeam = () =>
    act(async () => {
      await api('DELETE', `teams/${team.id}`);
      notify(`Deleted ${team.name}`, () =>
        act(async () => {
          await api('POST', `teams/${team.id}/restore`);
          choose(team.id);
        }),
      );
    });
  const deleteEntity = (e: EntityDto) =>
    act(async () => {
      await api('DELETE', `entities/${e.id}`);
      notify(`Deleted ${e.name}`, () => act(() => api('POST', `entities/${e.id}/restore`)));
    });

  return (
    <main>
      <section className="band board" aria-label="Team">
        <div className="row top">
          <h1>Team builder</h1>
          <span role="status">{status}</span>
        </div>
        <div className="row">
          <select aria-label="Choose a team" value={team.id} onChange={(e) => choose(e.target.value)}>
            {state.teams.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <input
            // Remounts when the saved name changes, so the field always starts from it.
            key={`${team.id}:${team.name}`}
            type="text"
            aria-label="Team name"
            defaultValue={team.name}
            maxLength={LIMITS.teamName}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (!name) e.target.value = team.name;
              else if (name !== team.name) act(() => api('PATCH', `teams/${team.id}`, { name }));
            }}
          />
          <button onClick={newTeam}>New team</button>
          <button onClick={deleteTeam}>Delete team</button>
        </div>
        <label className="context">
          Context (optional)
          <input
            key={`${team.id}:${team.context}`}
            type="text"
            defaultValue={team.context}
            maxLength={LIMITS.teamContext}
            placeholder="Where should this team prove itself? Planning a wedding, for example"
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              const context = e.target.value.trim();
              if (context !== team.context) act(() => api('PATCH', `teams/${team.id}`, { context }));
            }}
          />
        </label>
        <div className="slots">
          {Array.from({ length: LIMITS.membersPerTeam }, (_, i) => {
            const e = members[i];
            if (e)
              return (
                <div className="slot" key={e.id}>
                  <button className="x" aria-label={`Remove ${e.name}`} onClick={() => removeMember(e)}>×</button>
                  <Face name={e.name} />
                  <b>{e.name}</b>
                </div>
              );
            if (i === members.length)
              return (
                <div className="slot add" key="add">
                  <button onClick={() => document.getElementById('library')?.scrollIntoView()}>Add a member</button>
                </div>
              );
            return <div key={i} />;
          })}
        </div>
        <div className="row go-row">
          <button className="go" disabled={!!analyzing || members.length < 2} onClick={() => analyze(current)}>
            {analyzing
              ? 'Analyzing…'
              : members.length < 2
                ? 'Add at least two members'
                : current
                  ? 'Get a fresh take'
                  : 'Analyze this team'}
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={useKnowledge}
              onChange={(e) => {
                setKnowledge(e.target.checked);
                localStorage.setItem(KNOW_KEY, e.target.checked ? 'on' : 'off');
              }}
            />
            Use general knowledge about famous things too
          </label>
          <span>
            {state.analysesLeft} {state.analysesLeft === 1 ? 'analysis' : 'analyses'} left today
          </span>
        </div>
      </section>

      <section className="band soft result" aria-label="Analysis" aria-live="polite">
        <Results
          analysis={analysis}
          members={members.length}
          busy={analyzing === team.id}
          error={failure?.teamId === team.id ? failure.message : ''}
          switched={switched}
        />
        {analysis && !analysis.example && (
          <p>
            <button className="share-open" onClick={() => setSharing(team.id)}>Share this analysis</button>
          </p>
        )}
      </section>

      <section className="band" aria-labelledby="compare-title">
        <h2 id="compare-title">Side by side</h2>
        <p className="mut">Every attribute in this team. Numbers that share a name and unit get an average.</p>
        {rows.length ? (
          <div className="scroll" tabIndex={0} role="region" aria-label="Comparison table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Attribute</th>
                  {members.map((e) => (
                    <th scope="col" key={e.id}>{e.name}</th>
                  ))}
                  <th scope="col">Average</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name}>
                    <th scope="row">{r.name}</th>
                    {r.cells.map((a, i) =>
                      a ? <td key={members[i]!.id}>{show(a)}</td> : <td key={members[i]!.id} className="mut">Not set</td>,
                    )}
                    <td>{r.average}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Add members with attributes to compare them.</p>
        )}
      </section>

      <section className="band soft" id="library" aria-labelledby="library-title">
        <div className="row between">
          <h2 id="library-title">Everyone and everything</h2>
          <div className="row">
            <button className="main" onClick={() => setEditing({ entity: null })}>New entity</button>
            <label className="filebutton">
              Add from resume
              <input
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={(e) => {
                  const resume = e.target.files?.[0];
                  e.target.value = '';
                  if (resume) setEditing({ entity: null, resume });
                }}
              />
            </label>
            <button onClick={() => setJsonOpen(true)}>Import or export JSON</button>
          </div>
        </div>
        <input
          className="search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names and attributes"
          aria-label="Search entities"
        />
        <p className="mut">
          Napoleon, the hammer and jazz are samples. Edit or delete them. A resume’s text is sent to an AI service to be read.
        </p>
        <div className="cards">
          {shown.map((e) => {
            const on = team.memberIds.includes(e.id);
            return (
              <article className="card" key={e.id} aria-label={e.name}>
                <header>
                  <Face name={e.name} />
                  <div>
                    <h3>{e.name}</h3>
                    {e.isPrivatePerson && <span className="mut">Private person</span>}
                  </div>
                </header>
                <dl>
                  {e.attributes.length ? (
                    e.attributes.map((a) => (
                      <div key={a.key}>
                        <dt>{a.key}</dt>
                        <dd>{show(a)}</dd>
                      </div>
                    ))
                  ) : (
                    <div className="mut">No attributes yet</div>
                  )}
                </dl>
                <div className="row">
                  <button className={on ? '' : 'main'} disabled={!on && full} onClick={() => (on ? removeMember(e) : addMember(e))}>
                    {on ? 'Remove from team' : full ? 'Team is full' : 'Add to team'}
                  </button>
                  <button onClick={() => setEditing({ entity: e })}>Edit</button>
                  <button onClick={() => deleteEntity(e)}>Delete</button>
                </div>
              </article>
            );
          })}
          {!shown.length && <p>{needle ? 'Nothing matches that search.' : 'Nothing here yet. Add your first entity.'}</p>}
        </div>
      </section>

      {editing && (
        <EntityEditor
          entity={editing.entity}
          resume={editing.resume}
          knownKeys={[...new Set(state.entities.flatMap((e) => e.attributes.map((a) => a.key)))]}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            await run(() =>
              editing.entity ? api('PUT', `entities/${editing.entity.id}`, input) : api('POST', 'entities', input),
            );
            setEditing(null);
            notify(`Saved ${input.name}`);
          }}
        />
      )}
      {sharing && <ShareDialog teamId={sharing} onClose={() => setSharing(null)} />}
      {jsonOpen && (
        <JsonDialog
          initial={toExport(state.entities)}
          onClose={() => setJsonOpen(false)}
          onCopied={() => notify('Copied')}
          onImport={async (json) => {
            const { count } = await run(() => api<{ count: number }>('POST', 'import', { json }));
            setJsonOpen(false);
            notify(`Imported ${count} ${count === 1 ? 'entity' : 'entities'}`);
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast.message}
          {toast.undo && (
            <button
              onClick={() => {
                setToast(null);
                toast.undo!();
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </main>
  );
}
