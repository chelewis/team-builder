/** The public page's content, also used for the owner's preview. Renders plain text only. */
import type { Evidence } from '@/lib/analysis/schema';
import { HIDDEN_HEADLINE, type PublicPayload } from '@/lib/share/redact';
import { Face } from './Face';

function Cites({ list }: { list: Evidence[] }) {
  return list.map((c) => (
    <span className="ev" key={`${c.entity}:${c.attribute}`}>
      {c.entity}: {c.attribute}
    </span>
  ));
}

export function ShareView({ payload: p }: { payload: PublicPayload }) {
  const findings = (list: PublicPayload['strengths']) =>
    list.map((f) => (
      <li key={f.point}>
        {f.point}
        <div>
          <Cites list={f.evidence} />
        </div>
      </li>
    ));
  const domains = (list: PublicPayload['runnersUp']) =>
    list.map((d) => (
      <li key={d.name}>
        <b>{d.name}</b>
        <div>{d.why}</div>
      </li>
    ));
  const section = (title: string, items: React.ReactNode[]) =>
    items.length > 0 && (
      <div>
        <h3>{title}</h3>
        <ul>{items}</ul>
      </div>
    );

  return (
    <>
      <div className="board share-board">
        <p className="share-team">{p.teamName}</p>
        {p.context && <p>Context: {p.context}</p>}
        <div className="slots">
          {p.members.map((m) => (
            <div className="slot" key={m.name}>
              <Face name={m.name} />
              <b>{m.name}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="result share-result">
        {p.best.name !== HIDDEN_HEADLINE && <p>Best at</p>}
        <h2 className="best">{p.best.name}</h2>
        <p className="why">{p.best.why}</p>
        <div>
          <Cites list={p.best.evidence} />
        </div>
        <div className="cols">
          {section('Also good at', domains(p.runnersUp))}
          {section('Worst at', domains(p.worst ? [p.worst] : []))}
          {section('Strengths', findings(p.strengths))}
          {section('Weaknesses', findings(p.weaknesses))}
          {section(
            'Who does what',
            p.roles.map((r) => (
              <li key={r.entity}>
                <b>{r.entity}</b>
                <div>{r.role}</div>
              </li>
            )),
          )}
          {section('How to improve', p.improvements.map((x) => <li key={x}>{x}</li>))}
        </div>
        {p.missing && (
          <div className="missing">
            <p>Missing member</p>
            <h2>{p.missing.name}</h2>
            <p>{p.missing.why}</p>
          </div>
        )}
        {p.trimmed && <p className="mut trimmed">Parts that involve private members are left out.</p>}
      </div>
    </>
  );
}
