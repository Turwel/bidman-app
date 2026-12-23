import type { Tender } from './types';
import { daysTo } from './utils';

const DAY = 864e5;
const day = (d: string) => new Date(d.slice(0, 10) + 'T00:00:00').getTime();
const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** How close the deadline is: risk inside 3 days, a warning inside 14, otherwise on track. */
export const urgency = (d: number) => (d < 0 ? 'over' : d <= 3 ? 'risk' : d <= 14 ? 'warn' : 'ok');
export const timeLeft = (d: number) => (d < 0 ? 'Overdue' : d === 0 ? 'Due today' : d === 1 ? '1 day left' : `${d} days left`);

export type DeadlineRow = { t: Tender; d: number; used: number; clar: number | null; start: number };

/** Tenders with a deadline, soonest first, with the share of time used from opening to submission. */
export function deadlineRows(tenders: Tender[]): DeadlineRow[] {
  const now = Date.now();
  return tenders
    .filter((t) => t.deadline)
    .map((t) => {
      const end = day(t.deadline!);
      // Start from when the tender was opened; a tender opened on its deadline day still gets a visible span.
      const start = Math.min(day(t.created_at || new Date(now).toISOString()), end - DAY);
      const span = end - start;
      const clar = t.clarify_by ? clamp(((day(t.clarify_by) - start) / span) * 100) : null;
      return { t, d: daysTo(t.deadline)!, used: clamp(((now - start) / span) * 100), clar, start };
    })
    .sort((a, b) => a.d - b.d);
}
