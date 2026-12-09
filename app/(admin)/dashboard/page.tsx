'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { NewTenderDialog } from '@/components/NewTenderDialog';
import { BOARD_COLUMNS } from '@/lib/constants';
import { compliancePct } from '@/lib/metrics';
import type { Tender } from '@/lib/types';
import { daysTo, fmtDate, isLive, money } from '@/lib/utils';

function TenderCard({ t, client }: { t: Tender; client: string }) {
  const d = daysTo(t.deadline);
  const live = isLive(t.stage);
  const cls = d == null ? '' : d < 0 ? 'x' : d <= 7 ? 'w' : '';
  const pct = compliancePct(t.compliance);
  return (
    <Link className="tc" href={`/tenders/${t.id}`}>
      <span className="b">{(t.buyer || '').toUpperCase()}</span>
      <span className="n">{t.title}</span>
      {client && <span className="note">Client: {client}</span>}
      <span className="m">
        <span>{t.deadline ? 'Due ' + fmtDate(t.deadline) : 'No deadline'}</span>
        {d != null && live && <span className={`pill ${cls}`}>{d < 0 ? 'Overdue' : `${d}d`}</span>}
      </span>
      {live && <div className="bar" title={`Compliance ${pct}%`}><i style={{ width: `${pct}%` }} /></div>}
    </Link>
  );
}

export default function Dashboard() {
  const { tenders, loaded, clientName } = useWorkspace();
  const [open, setOpen] = useState(false);
  const all = Object.values(tenders);
  const live = all.filter((t) => isLive(t.stage));
  const due = live.filter((t) => { const d = daysTo(t.deadline); return d != null && d >= 0 && d <= 14; }).length;
  const won = all.filter((t) => t.stage === 'won').length;
  const lost = all.filter((t) => t.stage === 'lost').length;
  const value = live.reduce((s, t) => s + (Number(t.value) || 0), 0);
  const inCol = (c: string, t: Tender) => (c === 'closed' ? ['won', 'lost', 'nobid'].includes(t.stage) : t.stage === c);

  if (!loaded) return <div className="empty">Loading your workspace…</div>;

  return (
    <>
      <div className="top">
        <div><h1>Tender pipeline</h1><div className="sub">{live.length} live · {due} due in the next 14 days</div></div>
        <button className="btn" onClick={() => setOpen(true)}>＋ New tender</button>
      </div>
      <div className="grid kpis">
        <div className="card kpi"><div className="l">Live bids</div><div className="v">{live.length}</div></div>
        <div className="card kpi"><div className="l">Due in 14 days</div><div className="v">{due}</div></div>
        <div className="card kpi"><div className="l">Live pipeline value</div><div className="v">{money(value)}</div></div>
        <div className="card kpi">
          <div className="l">Win rate</div>
          <div className="v">{won + lost ? Math.round((won / (won + lost)) * 100) + '%' : '—'}</div>
          <div className="note">{won} won · {lost} lost</div>
        </div>
      </div>
      {all.length ? (
        <div className="board">
          {BOARD_COLUMNS.map(([c, n]) => {
            const items = all.filter((t) => inCol(c, t)).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
            return (
              <div className="col" key={c}>
                <h3>{n}<span>{items.length}</span></h3>
                {items.map((t) => <TenderCard key={t.id} t={t} client={clientName(t.client_id)} />)}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card empty mt">
          <h2>No tenders yet</h2>
          <p>Add your first opportunity to start the pipeline.</p>
          <button className="btn" onClick={() => setOpen(true)}>＋ New tender</button>
        </div>
      )}
      {open && <NewTenderDialog onClose={() => setOpen(false)} />}
    </>
  );
}
