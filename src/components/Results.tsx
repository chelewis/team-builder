import type { AnalysisDto } from '@/lib/api-types';
import type { Evidence } from '@/lib/analysis/schema';

function Cites({ list }: { list: Evidence[] }) {
  return list.map((c) => (
    <span className="ev" key={`${c.entity}:${c.attribute}`}>
      {c.entity}: {c.attribute}
    </span>
  ));
}

type Props = { analysis: AnalysisDto | null; members: number; busy: boolean; error: string; switched: boolean };

/** Everything here came from users or the AI, so it is only ever rendered as text. */
export function Results({ analysis, members, busy, error, switched }: Props) {
  const top = (
    <>
      {error && <p className="note err" role="alert">{error}</p>}
      {busy && <p className="note">Analyzing the team. This usually takes about 15 seconds.</p>}
    </>
  );

  if (!analysis) {
    return (
      <>
        {top}
        <h2>{members < 2 ? 'Pick at least two members' : 'Ready to analyze'}</h2>
        <p>You’ll get the team’s best domain, its worst one, strengths, weaknesses and who to add.</p>
      </>
    );
  }

  const r = analysis.result;
  const points = (list: typeof r.strengths) =>
    list.map((p) => (
      <li key={p.point}>
        {p.point}
        <div>{p.evidence.length ? <Cites list={p.evidence} /> : <span className="ev">Based on the whole team</span>}</div>
      </li>
    ));
  const domains = (list: typeof r.runnersUp) =>
    list.map((d) => (
      <li key={d.name}>
        <b>{d.name}</b>
        <div>{d.why}</div>
      </li>
    ));

  return (
    <>
      {top}
      {analysis.example ? (
        <p className="note">This is an example analysis. Analyze the team to get a real one.</p>
      ) : analysis.outOfDate || switched ? (
        <p className="note">The team has changed since this analysis. Analyze again to update it.</p>
      ) : null}
      {analysis.context && <p className="context-used">Context: {analysis.context}</p>}
      <p>Best at</p>
      <h2 className="best">{r.best.name}</h2>
      <p className="why">{r.best.why}</p>
      <div>
        <Cites list={r.best.evidence} />
      </div>
      {analysis.previousBest && <p className="mut">Previous analysis said: {analysis.previousBest}</p>}
      <div className="cols">
        <div><h3>Also good at</h3><ul>{domains(r.runnersUp)}</ul></div>
        <div><h3>Worst at</h3><ul>{domains([r.worst])}</ul></div>
        <div><h3>Strengths</h3><ul>{points(r.strengths)}</ul></div>
        <div><h3>Weaknesses</h3><ul>{points(r.weaknesses)}</ul></div>
        <div>
          <h3>Who does what</h3>
          <ul>
            {r.roles.map((x) => (
              <li key={x.entity}><b>{x.entity}</b><div>{x.role}</div></li>
            ))}
          </ul>
        </div>
        <div>
          <h3>How to improve</h3>
          <ul>{r.improvements.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </div>
      <div className="missing">
        <p>Missing member</p>
        <h2>{r.missing.name}</h2>
        <p>{r.missing.why}</p>
      </div>
    </>
  );
}
