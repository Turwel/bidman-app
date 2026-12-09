import Link from 'next/link';
import { supabaseServer } from '@/lib/supabase/server';
import { STAGE_NAME } from '@/lib/constants';
import { compliancePct, questionsPct } from '@/lib/metrics';
import type { ClientReport } from '@/lib/types';
import { daysTo, fmtDate, isLive } from '@/lib/utils';
import { Ring } from '@/components/Icon';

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
            <Link key={r.id} href={`/portal/${r.id}`} className="tc pcard">
              <span className="m"><span className="b">{r.buyer}</span><span className={`pill ${live ? 'ok' : ''}`}>{STAGE_NAME[r.stage]}</span></span>
              <span className="pc-body">
                <span className="pc-text">
                  <span className="n">{r.title}</span>
                  <span className="note">{r.deadline ? 'Due ' + fmtDate(r.deadline) : 'No deadline'}{live && d != null ? (d < 0 ? ' · deadline passed' : ` · ${d} days left`) : ''}</span>
                  <span className="note">Compliance {compliancePct(r.compliance)}%</span>
                </span>
                <Ring pct={questionsPct(r.questions)} size={64} stroke={8} label={`Answers ${questionsPct(r.questions)}% ready`} />
              </span>
              {live && open > 0 && <span className="pill x" style={{ alignSelf: 'flex-start' }}>{open} {open === 1 ? 'item' : 'items'} needed from you</span>}
            </Link>
          );
        })}
      </div>
    </>
  );
}
