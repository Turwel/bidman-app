'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { NewTenderDialog } from '@/components/NewTenderDialog';
import { Icon, Ring } from '@/components/Icon';
import { departmentLabel, departmentNames, DEPARTMENTS } from '@/lib/departments';
import { BOARD_COLUMNS, STAGE_NAME } from '@/lib/constants';
import { bidScore, questionsPct } from '@/lib/metrics';
import type { Tender } from '@/lib/types';
import { daysTo, fmtDate, isLive, money } from '@/lib/utils';
import { needsAttention, upkeep } from '@/lib/upkeep';
import { ClientReplies } from '@/components/ClientReplies';
import { DeadlineTracker } from '@/components/DeadlineTracker';

const openItems = (t: Tender) => (t.compliance || []).filter((c) => c.status === 'todo' || c.status === 'flag').length;
const flagged = (t: Tender) => (t.compliance || []).filter((c) => c.status === 'flag').length;

function TenderCard({ t, client }: { t: Tender; client: string }) {
  const d = daysTo(t.deadline);
  const live = isLive(t.stage);
  const urgent = live && d != null && d <= 7;
  const q = t.questions || [];
  const ready = q.filter((x) => x.status === 'review' || x.status === 'final').length;
  const gaps = flagged(t);
  const score = bidScore(t);
  return (
    <Link className={`tc ${urgent ? 'urgent' : ''}`} href={`/tenders/${t.id}`}>
      <span className="m">
        <span className="b">{t.buyer || 'Buyer not set'}{t.value ? ' · ' + money(t.value) : ''}</span>
        {live && d != null && <b className={urgent ? 'risk' : ''}>{d < 0 ? 'Overdue' : `${d}d`}</b>}
      </span>
      <span className="n">{t.title}</span>
      {!!t.departments?.length && <span className="note">{departmentNames(t.departments)}</span>}
      {client && <span className="note">for {client}</span>}
      {live && q.length > 0 && (
        <>
          <div className="bar" title={`${questionsPct(q)}% of answers ready`}><i style={{ width: `${questionsPct(q)}%` }} /></div>
          <span className="m"><span>{ready} of {q.length} answers ready</span>{gaps > 0 && <b className="risk">{gaps} {gaps === 1 ? 'gap' : 'gaps'}</b>}</span>
        </>
      )}
      {live && !q.length && (
        <span className="tags">
          {score > 0 && <span className="tag ok">Score {score}/30</span>}
          {t.decision && <span className="tag">{t.decision === 'bid' ? 'Go' : 'No-bid'}</span>}
          {t.deadline && <span className="tag">Due {fmtDate(t.deadline)}</span>}
        </span>
      )}
      {!live && (
        <span className="tags">
          <span className={`tag ${t.stage === 'won' ? 'ok' : ''}`}>
            {STAGE_NAME[t.stage]}{t.stage === 'won' && t.quality_score ? ` · ${t.quality_score} quality` : ''}
          </span>
          {t.lessons && <span className="tag">Lessons logged</span>}
        </span>
      )}
    </Link>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { tenders, loaded, clientName, library } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('');
  const all = Object.values(tenders);
  const live = all.filter((t) => isLive(t.stage));
  const soon = live
    .map((t) => ({ t, d: daysTo(t.deadline) }))
    .filter((x): x is { t: Tender; d: number } => x.d != null && x.d >= 0 && x.d <= 14)
    .sort((a, b) => a.d - b.d);
  const thisWeek = soon.filter((x) => x.d <= 7).length;
  const won = all.filter((t) => t.stage === 'won').length;
  const lost = all.filter((t) => t.stage === 'lost').length;
  const winRate = won + lost ? Math.round((won / (won + lost)) * 100) : null;
  const value = live.reduce((s, t) => s + (Number(t.value) || 0), 0);
  const clients = new Set(live.map((t) => t.client_id).filter(Boolean)).size;
  const open_ = live.reduce((s, t) => s + openItems(t), 0);
  const flags = live.reduce((s, t) => s + flagged(t), 0);
  const withGaps = live.filter((t) => openItems(t) > 0).length;
  const q = query.trim().toLowerCase();
  const inDept = (t: Tender) => !dept || (dept === 'none' ? !t.departments?.length : !!t.departments?.includes(dept));
  const match = (t: Tender) => inDept(t) && (!q || [t.title, t.buyer, clientName(t.client_id)].some((s) => (s || '').toLowerCase().includes(q)));
  const inCol = (c: string, t: Tender) => (c === 'closed' ? ['won', 'lost', 'nobid'].includes(t.stage) : t.stage === c);

  if (!loaded) return <div className="empty">Loading your workspace…</div>;

  const headline = thisWeek
    ? `${thisWeek} ${thisWeek === 1 ? 'deadline needs' : 'deadlines need'} you this week.`
    : live.length ? 'No deadlines this week.' : 'Ready for the next opportunity.';

  return (
    <>
      <div className="toolbar">
        <label className="search">
          <Icon name="search" size={16} />
          <span className="sr">Search tenders</span>
          <input type="search" placeholder="Search tenders, buyers or clients" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select value={dept} onChange={(e) => setDept(e.target.value)} style={{ width: 'auto' }} aria-label="Department">
          <option value="">All departments</option>
          {DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{departmentLabel(d.id)}</option>)}
          <option value="none">Department not set</option>
        </select>
        <button className="btn right" onClick={() => setOpen(true)}><Icon name="plus" size={16} />New tender</button>
      </div>

      <div className="top">
        <div>
          <div className="note">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1>{greeting()}. {headline}</h1>
        </div>
      </div>

      <div className="grid kpis">
        <div className="card kpi">
          <div className="l"><Icon name="pipeline" size={15} />Live tenders</div>
          <div className="v">{live.length}</div>
          <div className="note">{soon.length} due in the next 14 days</div>
        </div>
        <div className="card kpi">
          <div className="l"><Icon name="pound" size={15} />Pipeline value</div>
          <div className="v">{money(value)}</div>
          <div className="note">{clients ? `Across ${clients} ${clients === 1 ? 'client' : 'clients'}` : 'Live bids only'}</div>
        </div>
        <div className="card kpi">
          <div className="l"><Icon name="trophy" size={15} />Win rate</div>
          <div className="kv"><span className="v">{winRate != null ? winRate + '%' : 'n/a'}</span><Ring pct={winRate ?? 0} label={`Win rate ${winRate ?? 0}%`} /></div>
          <div className="note">{won} won of {won + lost} decided</div>
        </div>
        <div className="card kpi">
          <div className="l"><Icon name="alert" size={15} />Open compliance items</div>
          <div className="kv"><span className={`v ${flags ? 'risk' : ''}`}>{open_}</span>{withGaps > 0 && <span className={`pill ${flags ? 'x' : 'w'}`}>{withGaps} {withGaps === 1 ? 'tender' : 'tenders'}</span>}</div>
          <div className="note">{flags ? `${flags} flagged as a risk` : 'Nothing flagged'}</div>
        </div>
      </div>

      {live.length > 0 && <DeadlineTracker tenders={live.filter(match)} clientName={clientName} />}

      {all.length ? (
        <div className="dash">
          <section className="dash-main">
            <div className="row"><h2 style={{ margin: 0 }}>Pipeline</h2>{q && <span className="note">Showing matches for “{query}”</span>}</div>
            <div className="scroll">
              <div className="board">
                {BOARD_COLUMNS.map(([c, n]) => {
                  const items = all.filter((t) => inCol(c, t) && match(t)).sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));
                  return (
                    <div className="col" key={c}>
                      <h3>{n}<span>{items.length}</span></h3>
                      {items.map((t) => <TenderCard key={t.id} t={t} client={clientName(t.client_id)} />)}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
          <aside className="dash-side">
            <section className="card">
              <h2>Next 14 days</h2>
              {soon.length ? (
                <ol className="timeline">
                  {soon.map(({ t, d }) => (
                    <li key={t.id} className={d <= 3 ? 'x' : d <= 7 ? 'w' : ''}>
                      <span className="when">{fmtDate(t.deadline)}{t.deadline_time ? ', ' + t.deadline_time : ''}</span>
                      <Link href={`/tenders/${t.id}`}>{t.title}</Link>
                      <span className="note">Submission deadline · {d === 0 ? 'today' : `${d} days`}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="note" style={{ margin: 0 }}>No deadlines in the next two weeks.</p>}
            </section>
            <ClientReplies />
            {(() => {
              const att = needsAttention(Object.values(library));
              if (!att.length) return null;
              return (
                <section className="card mt">
                  <h2>Library upkeep</h2>
                  <ul className="upkeep">
                    {att.slice(0, 5).map((x) => (
                      <li key={x.id}><span className={`pill ${upkeep(x).level}`}>{upkeep(x).label}</span><span>{x.title}</span></li>
                    ))}
                  </ul>
                  <Link className="linkbtn" href="/library">{att.length > 5 ? `See all ${att.length} in the library` : 'Open the library'}</Link>
                </section>
              );
            })()}
          </aside>
        </div>
      ) : (
        <div className="card empty mt">
          <h2>No tenders yet</h2>
          <p>Add your first opportunity to start the pipeline.</p>
          <button className="btn" onClick={() => setOpen(true)}><Icon name="plus" size={16} />New tender</button>
        </div>
      )}
      {open && <NewTenderDialog onClose={() => setOpen(false)} />}
    </>
  );
}
