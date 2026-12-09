import Link from 'next/link';
import { supabaseServer } from '@/lib/supabase/server';
import { STAGE_NAME } from '@/lib/constants';
import { compliancePct, questionsPct } from '@/lib/metrics';
import type { ClientReport } from '@/lib/types';
import { daysTo, fmtDate, isLive } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export default async function PortalHome() {
  const { data, error } = await supabaseServer().rpc('client_tender_reports');
  const reports = ((data as ClientReport[]) || []).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));

  return (
    <>
      <div className="top">
        <div><h1>Your tenders</h1><div className="sub">Live status of every bid we are running for you.</div></div>
      </div>
      {error && <div className="card err">Could not load your tenders. Please contact BIDMAN.</div>}
      {!error && !reports.length && (
        <div className="card empty"><h2>No tenders yet</h2><p>Your bids will appear here as soon as we start work on them.</p></div>
      )}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
        {reports.map((r) => {
          const d = daysTo(r.deadline);
          const live = isLive(r.stage);
          const open = r.compliance.filter((x) => x.status !== 'ok' && x.status !== 'na').length;
          return (
            <Link key={r.id} href={`/portal/${r.id}`} className="tc" style={{ padding: 18 }}>
              <span className="b">{(r.buyer || '').toUpperCase()}</span>
              <span className="n" style={{ fontSize: 17 }}>{r.title}</span>
              <span className="m">
                <span>{r.deadline ? 'Due ' + fmtDate(r.deadline) : 'No deadline'}</span>
                <span className="pill">{STAGE_NAME[r.stage]}</span>
              </span>
              {live && d != null && <span className="note">{d < 0 ? 'Deadline passed' : `${d} days left`}</span>}
              <span className="note">Compliance {compliancePct(r.compliance)}% · Answers ready {questionsPct(r.questions)}%</span>
              {live && open > 0 && <span className="pill w" style={{ alignSelf: 'flex-start' }}>{open} items needed from you</span>}
            </Link>
          );
        })}
      </div>
    </>
  );
}
