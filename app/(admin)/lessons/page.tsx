'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { allLessons, pct, TOPICS, type PastLesson } from '@/lib/lessons';
import type { Lesson } from '@/lib/types';
import { fmtDate } from '@/lib/utils';

const KINDS = [['all', 'All'], ['weakness', 'Lost marks'], ['strength', 'Scored well']] as const;

/** Every lesson from every debrief, with the topics where marks keep being lost. */
export default function LessonsPage() {
  const { tenders, saveTender } = useWorkspace();
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('all');
  const [topic, setTopic] = useState('');
  const [q, setQ] = useState('');
  const [retired, setRetired] = useState(false);
  const list = useMemo(() => allLessons(Object.values(tenders)), [tenders]);
  const active = list.filter((l) => l.status !== 'retired');

  // Topics where two or more different tenders lost marks.
  const recurring = TOPICS.map((tp) => {
    const ls = active.filter((l) => l.topic === tp && l.kind === 'weakness');
    return { tp, n: ls.length, bids: new Set(ls.map((l) => l.tenderId)).size, last: ls[0] };
  }).filter((x) => x.bids >= 2).sort((a, b) => b.bids - a.bids);

  // How close the AI answer check was to the buyer's real scores.
  const pairs = Object.values(tenders).flatMap((t) => (t.questions || []).map((x) => {
    const ours = x.review?.score !== undefined && x.review?.score !== '' ? Number(x.review.score) * 10 : null;
    const theirs = pct(x.buyer_score, x.buyer_max);
    return ours != null && theirs != null ? { ours, theirs } : null;
  })).filter((x): x is { ours: number; theirs: number } => !!x);
  const mean = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

  const shown = list.filter((l) =>
    (retired || l.status !== 'retired') &&
    (kind === 'all' || l.kind === kind) &&
    (!topic || l.topic === topic) &&
    (!q.trim() || `${l.text} ${l.tenderTitle} ${l.buyer} ${l.question}`.toLowerCase().includes(q.trim().toLowerCase())));

  function setStatus(l: PastLesson, status: Lesson['status']) {
    const t = tenders[l.tenderId];
    if (!t?.debrief?.lessons) return;
    saveTender(t.id, { debrief: { ...t.debrief, lessons: t.debrief.lessons.map((x) => (x.id === l.id ? { ...x, status } : x)) } }, 200);
  }

  return (
    <>
      <div className="top"><div><h1>Lessons learned</h1><div className="sub">From buyer debriefs on every tender. Active lessons feed AI drafts and answer checks.</div></div></div>

      {!list.length ? (
        <div className="card empty">
          <h2>No lessons yet</h2>
          <p>When a result comes in, open the tender&apos;s Submit &amp; learn tab and read the buyer&apos;s debrief with AI, or add lessons yourself.</p>
        </div>
      ) : (
        <div className="split">
          <aside>
            {recurring.length > 0 && (
              <section className="card mb">
                <h2>Keeps losing marks</h2>
                <ul className="pastl">
                  {recurring.map((x) => (
                    <li key={x.tp}>
                      <button className="linkbtn" onClick={() => { setTopic(x.tp); setKind('weakness'); }}><b>{x.tp}</b></button>
                      <div className="note">{x.bids} tenders, {x.n} {x.n === 1 ? 'lesson' : 'lessons'}. Latest: {x.last?.text.slice(0, 110)}{(x.last?.text.length || 0) > 110 ? '…' : ''}</div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="card mb">
              <h2>By topic</h2>
              <ul className="topics">
                <li><button className={`linkbtn ${!topic ? 'on' : ''}`} onClick={() => setTopic('')}>All topics</button><span className="note">{active.length}</span></li>
                {TOPICS.map((tp) => {
                  const w = active.filter((l) => l.topic === tp && l.kind === 'weakness').length;
                  const s = active.filter((l) => l.topic === tp && l.kind === 'strength').length;
                  if (!w && !s) return null;
                  return <li key={tp}><button className={`linkbtn ${topic === tp ? 'on' : ''}`} onClick={() => setTopic(tp)}>{tp}</button><span className="note">{w ? `${w} lost` : ''}{w && s ? ', ' : ''}{s ? `${s} well` : ''}</span></li>;
                })}
              </ul>
            </section>
            <section className="card">
              <h2>AI answer check accuracy</h2>
              {pairs.length ? (
                <>
                  <p style={{ margin: 0 }}>Across {pairs.length} scored {pairs.length === 1 ? 'answer' : 'answers'}: AI check {mean(pairs.map((p) => p.ours))}%, buyer {mean(pairs.map((p) => p.theirs))}%.</p>
                  <p className="note">Average gap {mean(pairs.map((p) => Math.abs(p.theirs - p.ours)))} points. {mean(pairs.map((p) => p.theirs - p.ours)) < -5 ? 'The check is more generous than buyers: aim higher than it suggests.' : mean(pairs.map((p) => p.theirs - p.ours)) > 5 ? 'Buyers score higher than the check.' : ''}</p>
                </>
              ) : <p className="note">Enter the buyer&apos;s scores per question on a tender&apos;s Submit &amp; learn tab to compare them with the AI check.</p>}
            </section>
          </aside>

          <section className="card">
            <div className="row mb" style={{ gap: 10, flexWrap: 'wrap' }}>
              <div className="seg" role="tablist" aria-label="Lesson type">
                {KINDS.map(([k, n]) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{n}</button>)}
              </div>
              <input className="grow" aria-label="Search lessons" placeholder="Search lessons, tenders or buyers" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 180 }} />
              <label className="inlinecheck"><input type="checkbox" checked={retired} onChange={(e) => setRetired(e.target.checked)} />Show retired</label>
            </div>
            {topic && <p className="note">Topic: <b>{topic}</b> <button className="linkbtn" onClick={() => setTopic('')}>Clear</button></p>}
            {shown.length ? (
              <ul className="pastl big">
                {shown.map((l) => (
                  <li key={l.id} className={l.status === 'retired' ? 'off' : ''}>
                    <div className="row" style={{ gap: 8 }}>
                      <span className={`pill ${l.kind === 'weakness' ? 'w' : 'ok'}`}>{l.kind === 'weakness' ? 'Lost marks' : 'Scored well'}</span>
                      <span className="note grow">{l.topic}</span>
                      {!l.id.endsWith('-notes') && <button className="btn g s" onClick={() => setStatus(l, l.status === 'retired' ? 'active' : 'retired')}>{l.status === 'retired' ? 'Use again' : 'Retire'}</button>}
                    </div>
                    <p>{l.text}</p>
                    <div className="note">
                      <Link href={`/tenders/${l.tenderId}?tab=submit`}>{l.tenderTitle}</Link>
                      {l.buyer ? ` · ${l.buyer}` : ''}{l.result ? ` · ${l.result === 'won' ? 'Won' : 'Lost'}` : ''}{l.when ? ` · ${fmtDate(l.when)}` : ''}{l.question ? ` · ${l.question}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="note">No lessons match.</p>}
          </section>
        </div>
      )}
    </>
  );
}
