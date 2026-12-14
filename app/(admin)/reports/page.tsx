'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { Ring } from '@/components/Icon';
import { STAGES } from '@/lib/constants';
import { predictedQuality } from '@/lib/metrics';
import type { Tender } from '@/lib/types';
import { fmtDate, money } from '@/lib/utils';

type Group = { name: string; won: number; lost: number; nobid: number; live: number; wonValue: number };

/** Reads a score such as "72", "72%" or "36/50" as a percentage. */
function pct(s?: string): number | null {
  const m = String(s || '').match(/(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?/);
  if (!m) return null;
  const v = m[2] ? (Number(m[1]) / Number(m[2])) * 100 : Number(m[1]);
  return v >= 0 && v <= 100 ? v : null;
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const rate = (g: Pick<Group, 'won' | 'lost'>) => (g.won + g.lost ? Math.round((g.won / (g.won + g.lost)) * 100) : null);
/** The date a tender counts under: when it was submitted, else its deadline, else when it was created. */
const when = (t: Tender) => String(t.submitted_at || t.deadline || t.created_at || '').slice(0, 10);

function group(list: Tender[], key: (t: Tender) => string): Group[] {
  const m = new Map<string, Group>();
  for (const t of list) {
    const name = key(t) || 'Not set';
    const g = m.get(name) || { name, won: 0, lost: 0, nobid: 0, live: 0, wonValue: 0 };
    if (t.stage === 'won') { g.won++; g.wonValue += Number(t.value) || 0; }
    else if (t.stage === 'lost') g.lost++;
    else if (t.stage === 'nobid') g.nobid++;
    else g.live++;
    m.set(name, g);
  }
  return Array.from(m.values()).sort((a, b) => b.won + b.lost - (a.won + a.lost) || b.live - a.live || a.name.localeCompare(b.name));
}

function GroupTable({ title, rows }: { title: string; rows: Group[] }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {rows.length ? (
        <table>
          <thead><tr><th>Name</th><th>Won</th><th>Lost</th><th>Win rate</th><th>Live</th><th>No-bid</th><th>Won value</th></tr></thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.name}>
                <td>{g.name}</td><td>{g.won}</td><td>{g.lost}</td>
                <td>{rate(g) == null ? '—' : <span className="rate"><span className="minibar"><i style={{ width: `${rate(g)}%` }} /></span>{rate(g)}%</span>}</td>
                <td>{g.live}</td><td>{g.nobid}</td><td>{money(g.wonValue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="note">No tenders in this period.</p>}
    </section>
  );
}

export default function ReportsPage() {
  const { tenders, loaded, clientName } = useWorkspace();
  const [period, setPeriod] = useState('12');
  if (!loaded) return <div className="empty">Loading…</div>;

  const from = period === 'all' ? '' : new Date(Date.now() - Number(period) * 30.4 * 864e5).toISOString().slice(0, 10);
  const all = Object.values(tenders).filter((t) => !from || when(t) >= from);
  const decided = all.filter((t) => t.stage === 'won' || t.stage === 'lost');
  const won = all.filter((t) => t.stage === 'won');
  const overall = rate({ won: won.length, lost: decided.length - won.length });
  const quality = avg(decided.map((t) => pct(t.quality_score)).filter((x): x is number => x != null));
  const price = avg(decided.map((t) => pct(t.price_score)).filter((x): x is number => x != null));
  const predicted = decided
    .map((t) => ({ t, p: predictedQuality(t.questions), a: pct(t.quality_score) }))
    .filter((x): x is { t: Tender; p: number; a: number } => x.p != null && x.a != null);
  const gap = avg(predicted.map((x) => x.a - x.p));
  const byStage = STAGES.map(([k, n]) => ({ k, n, c: all.filter((t) => t.stage === k).length, v: all.filter((t) => t.stage === k).reduce((s, t) => s + (Number(t.value) || 0), 0) }));
  const maxStage = Math.max(1, ...byStage.map((x) => x.c));
  const lessons = decided.filter((t) => (t.feedback || t.lessons || '').trim()).sort((a, b) => when(b).localeCompare(when(a))).slice(0, 6);

  return (
    <>
      <div className="top">
        <div><h1>Win and loss</h1><div className="sub">How your bids are doing, by client, buyer and procedure. Fill in the result and scores on each tender&apos;s Submit and learn tab.</div></div>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} style={{ maxWidth: 200 }} aria-label="Period">
          <option value="3">Last 3 months</option><option value="6">Last 6 months</option><option value="12">Last 12 months</option><option value="all">All time</option>
        </select>
      </div>

      <div className="grid mb" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))' }}>
        <div className="card kpi"><div className="l">Win rate</div><div className="kv"><div className="v">{overall == null ? 'n/a' : overall + '%'}</div><Ring pct={overall ?? 0} size={44} stroke={5} /></div><div className="note">{won.length} won of {decided.length} decided</div></div>
        <div className="card kpi"><div className="l">Value won</div><div className="v">{money(won.reduce((s, t) => s + (Number(t.value) || 0), 0))}</div><div className="note">Estimated contract value</div></div>
        <div className="card kpi"><div className="l">Average quality score</div><div className="v">{quality == null ? 'n/a' : quality + '%'}</div><div className="note">Price score {price == null ? 'n/a' : price + '%'}</div></div>
        <div className="card kpi"><div className="l">Prediction vs result</div><div className={`v ${gap != null && gap < -5 ? 'risk' : ''}`}>{gap == null ? 'n/a' : (gap > 0 ? '+' : '') + gap + ' pts'}</div><div className="note">{predicted.length ? `Actual quality score against the AI answer check, over ${predicted.length} bids` : 'Needs answer checks and a quality score received'}</div></div>
      </div>

      <div className="grid mb" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,460px),1fr))' }}>
        <section className="card">
          <h2>Pipeline by stage</h2>
          <ul className="stagebars">
            {byStage.map((x) => (
              <li key={x.k}>
                <span>{x.n}</span>
                <span className={`minibar ${x.k}`}><i style={{ width: `${(x.c / maxStage) * 100}%` }} /></span>
                <b>{x.c}</b>
                <span className="note">{x.v ? money(x.v) : ''}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>Feedback and lessons</h2>
          {lessons.length ? (
            <ul className="lessons">
              {lessons.map((t) => (
                <li key={t.id}>
                  <div className="row"><span className={`pill ${t.stage === 'won' ? 'ok' : 'x'}`}>{t.stage === 'won' ? 'Won' : 'Lost'}</span><Link href={`/tenders/${t.id}?tab=submit`}>{t.title}</Link><span className="note right">{fmtDate(when(t))}</span></div>
                  {t.feedback && <p><b>Buyer:</b> {t.feedback.slice(0, 220)}{t.feedback.length > 220 ? '…' : ''}</p>}
                  {t.lessons && <p><b>Lesson:</b> {t.lessons.slice(0, 220)}{t.lessons.length > 220 ? '…' : ''}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="note">Buyer feedback and lessons from decided tenders show here.</p>}
        </section>
      </div>

      <div className="grid" style={{ gap: 16 }}>
        <GroupTable title="By client" rows={group(all, (t) => clientName(t.client_id))} />
        <GroupTable title="By buyer" rows={group(all, (t) => t.buyer)} />
        <GroupTable title="By procedure" rows={group(all, (t) => t.procedure)} />
      </div>
    </>
  );
}
