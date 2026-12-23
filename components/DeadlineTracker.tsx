'use client';
import Link from 'next/link';
import { useState } from 'react';
import { deadlineRows, timeLeft, urgency } from '@/lib/deadlines';
import { departmentLabel, DEPARTMENTS } from '@/lib/departments';
import { exportDeadlinesDocx } from '@/lib/exportDeadlines';
import { questionsPct, tasksPct } from '@/lib/metrics';
import type { Tender } from '@/lib/types';
import { fmtDate } from '@/lib/utils';
import { Icon } from './Icon';

/**
 * One line per live tender: the time from when it was opened to its submission deadline, with today marked,
 * the clarification cut-off as a milestone, and how far the answers and tasks have got.
 */
export function DeadlineTracker({ tenders, clientName }: { tenders: Tender[]; clientName: (id: string | null) => string }) {
  const [picking, setPicking] = useState(false);
  // Only the choices the user changed: a tender with a deadline is in the report unless unticked.
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = deadlineRows(tenders);
  const undated = tenders.filter((t) => !t.deadline);
  const isIn = (t: Tender) => picked[t.id] ?? !!t.deadline;
  const chosen = [...rows.map((r) => r.t), ...undated].filter(isIn);

  async function exportReport() {
    setBusy(true);
    setError('');
    try { await exportDeadlinesDocx(chosen); setPicking(false); }
    catch (e) { setError('Export failed: ' + (e as Error).message); }
    setBusy(false);
  }

  return (
    <section className="card dl">
      <div className="dl-head">
        <div>
          <h2>Deadline tracker</h2>
          <p className="note">Time used from opening to submission for every live tender, soonest first.</p>
        </div>
        <div className="dl-key" aria-hidden="true">
          <span><i className="ok" />On track</span>
          <span><i className="warn" />Within 14 days</span>
          <span><i className="risk" />Within 3 days</span>
          <span><i className="mk" />Clarifications close</span>
        </div>
        {tenders.length > 0 && (
          <button className="btn g s" aria-expanded={picking} onClick={() => setPicking(!picking)}><Icon name="download" size={15} />Export report</button>
        )}
      </div>
      {picking && (
        <div className="dl-pick">
          <div className="row">
            <b>Tenders in the report</b>
            <span className="note">For one department head:</span>
            {DEPARTMENTS.filter((d) => tenders.some((t) => t.deadline && t.departments?.includes(d.id))).map((d) => (
              <button key={d.id} type="button" className="linkbtn" onClick={() => setPicked(Object.fromEntries(tenders.map((t) => [t.id, !!t.deadline && !!t.departments?.includes(d.id)])))}>{d.lead}</button>
            ))}
            <button type="button" className="linkbtn" onClick={() => setPicked({})}>All</button>
          </div>
          {[...rows.map((r) => r.t), ...undated].map((t) => (
            <label key={t.id}>
              <input type="checkbox" checked={isIn(t)} onChange={(e) => setPicked({ ...picked, [t.id]: e.target.checked })} />
              <span>{t.title}<span className="note"> · {t.deadline ? fmtDate(t.deadline) : 'no deadline yet'}{t.departments?.length ? ' · ' + t.departments.map(departmentLabel).join(', ') : ''}</span></span>
            </label>
          ))}
          <div className="row">
            <button className="btn s" onClick={exportReport} disabled={busy || !chosen.length}>{busy ? 'Preparing…' : `Download Word report (${chosen.length})`}</button>
            <button className="btn g s" onClick={() => setPicking(false)}>Cancel</button>
            {error && <span className="risk" role="alert">{error}</span>}
          </div>
        </div>
      )}

      {rows.length ? (
        <ul className="dl-rows">
          {rows.map(({ t, d, used, clar, start }) => {
            const u = urgency(d);
            const answers = (t.questions || []).length ? questionsPct(t.questions) : null;
            const tasks = (t.tasks || []).length ? tasksPct(t.tasks) : null;
            const who = [t.buyer, clientName(t.client_id) && `for ${clientName(t.client_id)}`].filter(Boolean).join(' · ');
            return (
              <li key={t.id} className={`dl-row dl-${u}`}>
                <Link className="dl-name" href={`/tenders/${t.id}`}>
                  <strong title={t.title}>{t.title}</strong>
                  <span className="note">{who || 'Buyer not set'}</span>
                  <span className="tags">
                    {t.departments?.length
                      ? t.departments.map((x) => <span key={x} className="tag ok">{departmentLabel(x)}</span>)
                      : <span className="tag">Department not set</span>}
                  </span>
                </Link>
                <div className="dl-track">
                  <div
                    className="dl-bar"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(used)}
                    aria-label={`${Math.round(used)}% of the time to the deadline used`}
                  >
                    <i style={{ width: `${used}%` }} />
                    {clar != null && (
                      <b className="dl-mk" style={{ left: `${clar}%` }} title={`Clarifications close ${fmtDate(t.clarify_by)}`} />
                    )}
                  </div>
                  <div className="dl-scale">
                    <span>Opened {fmtDate(new Date(start))}</span>
                    <span>{Math.round(used)}% of time used</span>
                    <span>{fmtDate(t.deadline)}{t.deadline_time ? `, ${t.deadline_time}` : ''}</span>
                  </div>
                </div>
                <div className="dl-meta">
                  <span className="dl-days">{timeLeft(d)}</span>
                  <span className="note">
                    {answers != null ? `Answers ${answers}%` : 'No questions yet'}
                    {tasks != null ? ` · Tasks ${tasks}%` : ''}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="note" style={{ margin: 0 }}>No live tender has a deadline yet. Upload the invitation to tender on a tender&apos;s Overview tab and the date is read for you.</p>
      )}
      {rows.length > 0 && undated.length > 0 && (
        <p className="note dl-foot">
          No deadline yet:{' '}
          {undated.map((t, i) => <span key={t.id}>{i ? ', ' : ''}<Link href={`/tenders/${t.id}`}>{t.title}</Link></span>)}.
          {' '}Upload the invitation to tender on its Overview tab and the date is read for you.
        </p>
      )}
    </section>
  );
}
