import { Q_STATUS_NAME, STAGE_NAME } from '@/lib/constants';
import { compliancePct, predictedQuality, questionsPct } from '@/lib/metrics';
import type { ClientReport, Tender } from '@/lib/types';
import { daysTo, fmtDate, isLive } from '@/lib/utils';
import { Ring } from './Icon';

/** Converts a full tender into the trimmed shape clients are allowed to see. */
export function toReport(t: Tender): ClientReport {
  return {
    id: t.id, title: t.title, buyer: t.buyer, deadline: t.deadline, deadline_time: t.deadline_time,
    stage: t.stage, decision: t.decision, updated_at: t.updated_at,
    compliance: (t.compliance || []).map((c) => ({ req: c.req, status: c.status, evidence: c.evidence })),
    tasks: (t.tasks || []).map((k) => ({ name: k.name, owner: k.owner, end: k.end, done: k.done })),
    questions: (t.questions || []).map((q) => ({ title: q.title, weight: q.weight, status: q.status, score: q.review?.score ?? null })),
  };
}

const decisionName = (d: string) => (d === 'bid' ? 'Bid' : d === 'nobid' ? 'No-bid' : 'Pending');

function parts(r: ClientReport) {
  const open = r.compliance.filter((x) => x.status !== 'ok' && x.status !== 'na');
  const next = r.tasks.filter((x) => !x.done).sort((a, b) => (a.end || '').localeCompare(b.end || '')).slice(0, 6);
  const p = predictedQuality(r.questions);
  return { open, next, p };
}

export function reportText(r: ClientReport) {
  const { open, next, p } = parts(r);
  return `BID STATUS: ${r.title}
Buyer: ${r.buyer}
Deadline: ${fmtDate(r.deadline)} ${r.deadline_time || ''}
Stage: ${STAGE_NAME[r.stage] || r.stage} | Decision: ${decisionName(r.decision)}
Compliance: ${compliancePct(r.compliance)}% | Answers ready: ${questionsPct(r.questions)}% | Predicted quality: ${p != null ? p + '%' : 'n/a'}

Items we need from you:
${open.map((x) => '- ' + x.req + (x.evidence ? ' (' + x.evidence + ')' : '')).join('\n') || '- None'}

Next steps:
${next.map((x) => '- ' + x.name + (x.end ? ' by ' + fmtDate(x.end) : '')).join('\n') || '- None'}`;
}

export function ReportView({ r, showScores = true }: { r: ClientReport; showScores?: boolean }) {
  const { open, next, p } = parts(r);
  const d = daysTo(r.deadline);
  const live = isLive(r.stage);
  const qPct = questionsPct(r.questions);
  const finalPct = r.questions.length ? Math.round((r.questions.filter((x) => x.status === 'final').length / r.questions.length) * 100) : 0;
  const done = ['submitted', 'won', 'lost'].includes(r.stage);
  const steps: [string, number][] = [
    ['Decision to bid', r.decision === 'bid' || done ? 100 : 0],
    ['Compliance', compliancePct(r.compliance)],
    ['Writing answers', qPct],
    ['Final review', finalPct],
    ['Submitted', done ? 100 : 0],
  ];
  return (
    <div className="rep" id="rep">
      <div className="rep-hero">
        <div className="grow">
          <div className="note">{r.buyer} · Bid status report, {fmtDate(new Date())}</div>
          <h1 style={{ margin: '6px 0 8px' }}>{r.title}</h1>
          <div className="row">
            <span className={`pill ${live ? 'ok' : ''}`}>{STAGE_NAME[r.stage] || r.stage}</span>
            <span className="pill">Decision: {decisionName(r.decision)}</span>
            {r.deadline && <span className={`pill ${live && d != null && d <= 7 ? 'x' : ''}`}>Deadline {fmtDate(r.deadline)}{r.deadline_time ? ', ' + r.deadline_time : ''}{d != null && live ? ` · ${d} days left` : ''}</span>}
          </div>
        </div>
        <div className="rep-ring">
          <Ring pct={qPct} size={92} stroke={10} label={`Answers ${qPct}% ready`} />
          <div className="note"><b style={{ color: '#1b2433', fontSize: 15 }}>Answers ready</b><br />Compliance {compliancePct(r.compliance)}%{showScores && p != null ? <><br />Predicted quality {p}%</> : null}</div>
        </div>
      </div>

      <h2>Progress</h2>
      <div className="steps">
        {steps.map(([n, v]) => (
          <div key={n} className={v ? '' : 'todo'}>
            <div className="bar"><i style={{ width: `${v}%` }} /></div>
            {n}
          </div>
        ))}
      </div>

      <div className="rep-cols">
        <section>
          <h2>Items we need from you {open.length > 0 && <span className="pill x">{open.length}</span>}</h2>
          {open.length ? (
            <ul className="needs">{open.map((x, i) => <li key={i}><b>{x.req}</b>{x.evidence ? <span className="note">{x.evidence}</span> : null}</li>)}</ul>
          ) : <p className="note">Nothing outstanding on compliance.</p>}
          <h2>Next steps</h2>
          {next.length ? <ul>{next.map((x, i) => <li key={i}>{x.name}{x.owner ? ` (${x.owner})` : ''}{x.end ? ', by ' + fmtDate(x.end) : ''}</li>)}</ul> : <p className="note">No open tasks.</p>}
        </section>
        <section>
          <h2>Quality questions</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>Question</th><th>Weight</th><th>Status</th></tr></thead>
              <tbody>
                {r.questions.length ? r.questions.map((x, i) => (
                  <tr key={i}>
                    <td>{x.title}</td><td>{x.weight}%</td>
                    <td><span className={`pill ${x.status === 'final' ? 'ok' : x.status === 'drafting' || x.status === 'review' ? 'w' : ''}`}>{Q_STATUS_NAME[x.status] || 'Not started'}</span></td>
                  </tr>
                )) : <tr><td colSpan={3}>No questions added yet</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
