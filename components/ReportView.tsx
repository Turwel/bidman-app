import { Q_STATUS_NAME, STAGE_NAME } from '@/lib/constants';
import { compliancePct, predictedQuality, questionsPct } from '@/lib/metrics';
import type { ClientReport, Tender } from '@/lib/types';
import { daysTo, fmtDate, isLive } from '@/lib/utils';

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
  return (
    <div className="rep" id="rep">
      <div className="note">BIDMAN · Bid status report · {fmtDate(new Date())}</div>
      <h1 style={{ margin: '6px 0' }}>{r.title}</h1>
      <div className="note">{r.buyer} · Deadline {fmtDate(r.deadline)} {r.deadline_time}{d != null && isLive(r.stage) ? ` · ${d} days left` : ''}</div>
      <div className="scroll">
        <table style={{ marginTop: 16 }}>
          <thead><tr><th>Stage</th><th>Decision</th><th>Compliance</th><th>Answers ready</th>{showScores && <th>Predicted quality</th>}</tr></thead>
          <tbody><tr>
            <td>{STAGE_NAME[r.stage] || r.stage}</td><td>{decisionName(r.decision)}</td>
            <td>{compliancePct(r.compliance)}%</td><td>{questionsPct(r.questions)}%</td>
            {showScores && <td>{p != null ? p + '%' : '—'}</td>}
          </tr></tbody>
        </table>
      </div>
      <h2 style={{ marginTop: 20 }}>Questions</h2>
      <div className="scroll">
        <table>
          <thead><tr><th>Question</th><th>Weight</th><th>Status</th></tr></thead>
          <tbody>
            {r.questions.length ? r.questions.map((x, i) => (
              <tr key={i}><td>{x.title}</td><td>{x.weight}%</td><td>{Q_STATUS_NAME[x.status] || 'Not started'}</td></tr>
            )) : <tr><td colSpan={3}>No questions added yet</td></tr>}
          </tbody>
        </table>
      </div>
      <h2 style={{ marginTop: 20 }}>Items we need from you</h2>
      {open.length ? <ul>{open.map((x, i) => <li key={i}>{x.req}{x.evidence ? ' – ' + x.evidence : ''}</li>)}</ul> : <p>Nothing outstanding on compliance.</p>}
      <h2 style={{ marginTop: 20 }}>Next steps</h2>
      {next.length ? <ul>{next.map((x, i) => <li key={i}>{x.name}{x.owner ? ` (${x.owner})` : ''}{x.end ? ', by ' + fmtDate(x.end) : ''}</li>)}</ul> : <p>No open tasks.</p>}
    </div>
  );
}
