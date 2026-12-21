'use client';
import Link from 'next/link';
import { questionsPct, tasksPct } from '@/lib/metrics';
import type { Tender } from '@/lib/types';
import { daysTo, fmtDate } from '@/lib/utils';

const DAY = 864e5;
const day = (d: string) => new Date(d.slice(0, 10) + 'T00:00:00').getTime();
const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** How close the deadline is: risk inside 3 days, a warning inside 14, otherwise on track. */
const urgency = (d: number) => (d < 0 ? 'over' : d <= 3 ? 'risk' : d <= 14 ? 'warn' : 'ok');
const left = (d: number) => (d < 0 ? 'Overdue' : d === 0 ? 'Due today' : d === 1 ? '1 day left' : `${d} days left`);

/**
 * One line per live tender: the time from when it was opened to its submission deadline, with today marked,
 * the clarification cut-off as a milestone, and how far the answers and tasks have got.
 */
export function DeadlineTracker({ tenders, clientName }: { tenders: Tender[]; clientName: (id: string | null) => string }) {
  const now = Date.now();
  const rows = tenders
    .filter((t) => t.deadline)
    .map((t) => {
      const end = day(t.deadline!);
      // Start from when the tender was opened; a tender opened on its deadline day still gets a visible span.
      const start = Math.min(day(t.created_at || new Date(now).toISOString()), end - DAY);
      const span = end - start;
      const d = daysTo(t.deadline)!;
      const clar = t.clarify_by ? clamp(((day(t.clarify_by) - start) / span) * 100) : null;
      return { t, d, used: clamp(((now - start) / span) * 100), clar, start };
    })
    .sort((a, b) => a.d - b.d);
  const undated = tenders.filter((t) => !t.deadline);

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
      </div>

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
                  <span className="dl-days">{left(d)}</span>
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
