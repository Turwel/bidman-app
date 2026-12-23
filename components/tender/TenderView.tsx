'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { STAGES } from '@/lib/constants';
import type { Stage } from '@/lib/types';
import { daysTo, fmtDate, isLive } from '@/lib/utils';
import { useTender } from './useTender';
import { Icon } from '../Icon';
import { departmentLabel } from '@/lib/departments';
import { exportAnswersDocx } from '@/lib/exportDocx';
import { OverviewTab } from './OverviewTab';
import { DecideTab } from './DecideTab';
import { ComplianceTab } from './ComplianceTab';
import { PlanTab } from './PlanTab';
import { ClarificationsTab } from './ClarificationsTab';
import { QuestionsTab } from './QuestionsTab';
import { ReviewTab } from './ReviewTab';
import { SubmitTab } from './SubmitTab';
import { ReportTab } from './ReportTab';
import { PricingTab } from './PricingTab';
import { CommercialTab } from './CommercialTab';
import { MeasureTab } from './MeasureTab';

const TABS = [
  ['overview', 'Overview'], ['decide', 'Bid / No-bid'], ['compliance', 'Compliance'], ['clarify', 'Clarifications'], ['plan', 'Plan'],
  ['questions', 'Questions'], ['measure', 'Measure'], ['review', 'Review'], ['submit', 'Submit & learn'], ['report', 'Client'],
] as const;
const PACKAGE_TABS = [
  ['overview', 'Overview'], ['decide', 'Bid / No-bid'], ['pricing', 'Pricing'], ['measure', 'Measure'], ['commercial', 'Commercial'], ['compliance', 'Compliance'],
  ['clarify', 'Clarifications'], ['plan', 'Plan'], ['submit', 'Submit & learn'], ['report', 'Client'],
] as const;

export function TenderView({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const params = useSearchParams();
  const router = useRouter();
  const tab = params.get('tab') || 'overview';
  const pkg = t?.kind === 'package';
  const tabs = pkg ? PACKAGE_TABS : TABS;

  if (!ws.loaded) return <div className="empty">Loading…</div>;
  if (!t) return <div className="card empty"><h2>Tender not found</h2><Link className="btn" href="/dashboard">Back to pipeline</Link></div>;

  const d = daysTo(t.deadline);
  const client = ws.clientName(t.client_id);
  const live = isLive(t.stage);
  const gaps = (t.compliance || []).filter((c) => c.status === 'flag').length;
  const waiting = (t.clarifications || []).filter((c) => c.status === 'asked').length;
  const body = {
    overview: <OverviewTab id={id} />, decide: <DecideTab id={id} />, compliance: <ComplianceTab id={id} />, clarify: <ClarificationsTab id={id} />,
    plan: <PlanTab id={id} />, questions: <QuestionsTab id={id} />, review: <ReviewTab id={id} />,
    submit: <SubmitTab id={id} />, report: <ReportTab id={id} />,
    pricing: <PricingTab id={id} />, commercial: <CommercialTab id={id} />, measure: <MeasureTab id={id} />,
  }[tabs.some(([k]) => k === tab) ? tab : 'overview'] ?? <OverviewTab id={id} />;

  return (
    <>
      <div className="top thead">
        <Link className="iconbtn" href="/dashboard" aria-label="Back to pipeline"><Icon name="back" /></Link>
        <div className="grow">
          <div className="note">{pkg ? 'Subcontract package · ' : ''}{t.buyer}{pkg && t.package?.end_client ? ' for ' + t.package.end_client : ''}{client ? ' · for ' + client : ''}</div>
          <h1>{t.title}</h1>
        </div>
        {t.departments?.length
          ? t.departments.map((x) => <span key={x} className="pill">{departmentLabel(x)}</span>)
          : <Link className="pill w" href={`/tenders/${id}?tab=overview`} title="Set it on the Overview tab so AI uses the right library items">Department not set</Link>}
        {t.deadline && (
          <span className={`pill ${live && d != null && d <= 7 ? 'x' : ''}`}>
            {live && d != null ? (d < 0 ? 'Overdue · ' : `${d} days left · `) : 'Deadline '}{fmtDate(t.deadline)}{t.deadline_time ? ', ' + t.deadline_time : ''}
          </span>
        )}
        {!pkg && <button className="btn g s" onClick={() => exportAnswersDocx(t).catch((e) => ws.toast('Export failed: ' + (e as Error).message))} disabled={!(t.questions || []).length} title="Download every answer as a Word document">
          <Icon name="download" size={15} />Export Word
        </button>}
        <select value={t.stage} onChange={(e) => save({ stage: e.target.value as Stage }, 200)} style={{ width: 'auto' }} aria-label="Stage">
          {STAGES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </div>
      <nav className="tabs">
        {tabs.map(([k, n]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => router.replace(`/tenders/${id}?tab=${k}`, { scroll: false })}>{n}{k === 'compliance' && gaps > 0 && <span className="count">{gaps}</span>}{k === 'clarify' && waiting > 0 && <span className="count n" title="Waiting for the buyer's answer">{waiting}</span>}</button>
        ))}
      </nav>
      {body}
    </>
  );
}
