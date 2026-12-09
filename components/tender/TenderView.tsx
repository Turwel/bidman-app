'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { STAGES } from '@/lib/constants';
import type { Stage } from '@/lib/types';
import { daysTo, fmtDate, isLive } from '@/lib/utils';
import { useTender } from './useTender';
import { OverviewTab } from './OverviewTab';
import { DecideTab } from './DecideTab';
import { ComplianceTab } from './ComplianceTab';
import { PlanTab } from './PlanTab';
import { QuestionsTab } from './QuestionsTab';
import { ReviewTab } from './ReviewTab';
import { SubmitTab } from './SubmitTab';
import { ReportTab } from './ReportTab';

const TABS = [
  ['overview', 'Overview'], ['decide', 'Bid / No-bid'], ['compliance', 'Compliance'], ['plan', 'Plan'],
  ['questions', 'Questions'], ['review', 'Review'], ['submit', 'Submit & learn'], ['report', 'Client report'],
] as const;

export function TenderView({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const params = useSearchParams();
  const router = useRouter();
  const tab = params.get('tab') || 'overview';

  if (!ws.loaded) return <div className="empty">Loading…</div>;
  if (!t) return <div className="card empty"><h2>Tender not found</h2><Link className="btn" href="/dashboard">Back to pipeline</Link></div>;

  const d = daysTo(t.deadline);
  const client = ws.clientName(t.client_id);
  const body = {
    overview: <OverviewTab id={id} />, decide: <DecideTab id={id} />, compliance: <ComplianceTab id={id} />,
    plan: <PlanTab id={id} />, questions: <QuestionsTab id={id} />, review: <ReviewTab id={id} />,
    submit: <SubmitTab id={id} />, report: <ReportTab id={id} />,
  }[tab] ?? <OverviewTab id={id} />;

  return (
    <>
      <div className="top">
        <div>
          <div className="note">{t.buyer}{client ? ' · for ' + client : ''}</div>
          <h1>{t.title}</h1>
          <div className="sub">
            {t.deadline && <>Deadline {fmtDate(t.deadline)}, {t.deadline_time} · </>}
            {d != null && isLive(t.stage) && (d < 0 ? <b style={{ color: 'var(--risk)' }}>Overdue</b> : <b>{d} days left</b>)}
          </div>
        </div>
        <div className="row">
          <select value={t.stage} onChange={(e) => save({ stage: e.target.value as Stage }, 200)} style={{ width: 'auto' }} aria-label="Stage">
            {STAGES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
          <Link className="btn g" href="/dashboard">← Pipeline</Link>
        </div>
      </div>
      <nav className="tabs">
        {TABS.map(([k, n]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => router.replace(`/tenders/${id}?tab=${k}`, { scroll: false })}>{n}</button>
        ))}
      </nav>
      {body}
    </>
  );
}
