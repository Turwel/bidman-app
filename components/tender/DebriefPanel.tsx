'use client';
import { useState } from 'react';
import { postJSON } from '@/lib/aiClient';
import { pct, TOPICS } from '@/lib/lessons';
import { uploadAndRead } from '@/lib/tenderFiles';
import type { Debrief, Lesson, Question } from '@/lib/types';
import { rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { useTender } from './useTender';

type Read = {
  source: string; result: '' | 'won' | 'lost'; quality_score: string; price_score: string; winner_quality: string; winner_price: string; summary: string;
  questions: { id: string; score: number | null; max: number | null; comment: string }[];
  lessons: { topic: string; kind: 'strength' | 'weakness'; text: string; question: string }[];
};

const today = () => new Date().toISOString().slice(0, 10);
const blank = (x: Partial<Lesson> = {}): Lesson => ({ id: rid(), topic: 'Other', kind: 'weakness', text: '', question: '', status: 'active', created_on: today(), ...x });
const numOrBlank = (v: string): number | '' => (v.trim() === '' || !Number.isFinite(Number(v)) ? '' : Number(v));

/** The buyer's debrief: scores per question, the winner's scores and the lessons kept for future bids. */
export function DebriefPanel({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const [busy, setBusy] = useState('');
  const [paste, setPaste] = useState<string | null>(null);
  if (!t) return null;
  const d: Debrief = t.debrief || {};
  const lessons = d.lessons || [];
  const qs = t.questions || [];
  const setD = (p: Partial<Debrief>, delay = 600) => save({ debrief: { ...d, ...p } }, delay);
  const setLessons = (next: Lesson[], delay = 600) => setD({ lessons: next }, delay);
  const patchL = (lid: string, p: Partial<Lesson>, delay?: number) => setLessons(lessons.map((l) => (l.id === lid ? { ...l, ...p } : l)), delay);
  const setQ = (qid: string, p: Partial<Question>) => save({ questions: qs.map((q) => (q.id === qid ? { ...q, ...p } : q)) });

  /** Fills what the debrief gives. Keeps anything already typed, and adds only new lessons. */
  function apply(r: Read) {
    const seen = new Set(lessons.map((l) => l.text.toLowerCase().trim()));
    const fresh = r.lessons.filter((l) => !seen.has(l.text.toLowerCase().trim())).map((l) => blank(l));
    const byQ = new Map(r.questions.map((x) => [x.id, x]));
    const patch: Parameters<typeof save>[0] = {
      debrief: {
        ...d,
        winner_quality: d.winner_quality || r.winner_quality,
        winner_price: d.winner_price || r.winner_price,
        source: r.source,
        lessons: [...lessons, ...fresh],
      },
      questions: qs.map((q) => {
        const x = byQ.get(q.id);
        if (!x) return q;
        return { ...q, buyer_score: x.score ?? q.buyer_score ?? '', buyer_max: x.max ?? q.buyer_max ?? '', buyer_comment: x.comment || q.buyer_comment || '' };
      }),
    };
    if (!t!.quality_score && r.quality_score) patch.quality_score = r.quality_score;
    if (!t!.price_score && r.price_score) patch.price_score = r.price_score;
    if (!String(t!.feedback || '').trim() && r.summary) patch.feedback = r.summary;
    if (!t!.result && r.result) { patch.result = r.result; patch.stage = r.result; }
    save(patch, 200);
    ws.toast([`${r.questions.length} question scores`, `${fresh.length} new lessons`, r.result && !t!.result ? `marked as ${r.result}` : ''].filter(Boolean).join(', ') + ' from the debrief');
  }

  async function readFiles(files: File[]) {
    setBusy('Reading the debrief…');
    try {
      const { results, skipped } = await uploadAndRead<Read>('/api/ai/debrief', 'results', id, files.slice(0, 1));
      if (results[0]) apply(results[0]);
      if (skipped.length) ws.toast('Not read: ' + skipped.join('; '));
    } catch (e) {
      ws.toast('Could not read the debrief: ' + (e as Error).message);
    }
    setBusy('');
  }

  async function readText() {
    if (!paste?.trim()) return ws.toast('Paste the feedback first');
    setBusy('Reading the feedback…');
    try {
      const r = await postJSON<{ results: Read[] }>('/api/ai/debrief', { tenderId: id, text: paste });
      if (r.results[0]) { apply({ ...r.results[0], source: 'Pasted feedback' }); setPaste(null); }
    } catch (e) {
      ws.toast('Could not read the feedback: ' + (e as Error).message);
    }
    setBusy('');
  }

  const scored = qs.filter((q) => q.title?.trim());
  return (
    <div className="card mt">
      <div className="row">
        <h2 style={{ margin: 0 }} className="grow">Debrief and lessons learned</h2>
        <UploadButton label="Read the debrief letter" busy={!!busy} onFiles={readFiles} />
        <button className="btn g s" onClick={() => setPaste(paste === null ? '' : null)} disabled={!!busy}>Paste the feedback</button>
      </div>
      <p className="note" style={{ margin: '4px 0 12px' }}>
        AI reads the buyer&apos;s feedback, fills the scores below and writes lessons. Active lessons are used when drafting and checking answers on later tenders.
        {d.source ? ` Last read from: ${d.source}.` : ''}
      </p>
      {busy && <p className="note" role="status">{busy}</p>}
      {paste !== null && (
        <div className="mb">
          <label htmlFor="db-paste">Buyer feedback</label>
          <textarea id="db-paste" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste the debrief email or evaluation comments" />
          <button className="btn s mt" onClick={readText} disabled={!!busy}><Icon name="spark" size={14} />Read with AI</button>
        </div>
      )}

      <div className="f2">
        <div><label htmlFor="db-wq">Winner&apos;s quality score</label><input id="db-wq" value={d.winner_quality || ''} onChange={(e) => setD({ winner_quality: e.target.value })} /></div>
        <div><label htmlFor="db-wp">Winner&apos;s price score</label><input id="db-wp" value={d.winner_price || ''} onChange={(e) => setD({ winner_price: e.target.value })} /></div>
      </div>

      {scored.length > 0 && (
        <>
          <h3 className="mt">Scores by question</h3>
          <div className="tablewrap">
            <table className="dbq">
              <thead><tr><th>Question</th><th>Our check</th><th>Buyer score</th><th>Out of</th><th>Buyer&apos;s comment</th></tr></thead>
              <tbody>
                {scored.map((q) => {
                  const ours = q.review?.score !== undefined && q.review?.score !== '' ? Number(q.review.score) * 10 : null;
                  const theirs = pct(q.buyer_score, q.buyer_max);
                  const gap = ours != null && theirs != null ? Math.round(theirs - ours) : null;
                  return (
                    <tr key={q.id}>
                      <td>{q.title}</td>
                      <td>{ours != null ? `${ours}%` : '—'}{gap != null && Math.abs(gap) >= 15 && <div className={`note ${gap < 0 ? 'risk' : ''}`}>{gap > 0 ? '+' : ''}{gap} points</div>}</td>
                      <td><input aria-label={`Buyer score for ${q.title}`} inputMode="decimal" value={q.buyer_score ?? ''} onChange={(e) => setQ(q.id, { buyer_score: numOrBlank(e.target.value) })} /></td>
                      <td><input aria-label={`Maximum score for ${q.title}`} inputMode="decimal" value={q.buyer_max ?? ''} onChange={(e) => setQ(q.id, { buyer_max: numOrBlank(e.target.value) })} /></td>
                      <td><textarea aria-label={`Buyer comment for ${q.title}`} rows={2} value={q.buyer_comment || ''} onChange={(e) => setQ(q.id, { buyer_comment: e.target.value })} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="note">&quot;Our check&quot; is the AI answer check score. A large gap means the check misjudged that answer.</p>
        </>
      )}

      <div className="row mt">
        <h3 className="grow" style={{ margin: 0 }}>Lessons</h3>
        <button className="btn g s" onClick={() => setLessons([...lessons, blank()], 200)}><Icon name="plus" size={14} />Add lesson</button>
      </div>
      {lessons.length ? (
        <div className="lessonlist">
          {lessons.map((l) => (
            <div key={l.id} className={`lesson ${l.status === 'retired' ? 'off' : ''}`}>
              <select aria-label="Lost marks or scored well" value={l.kind} onChange={(e) => patchL(l.id, { kind: e.target.value as Lesson['kind'] }, 200)}>
                <option value="weakness">Lost marks</option><option value="strength">Scored well</option>
              </select>
              <select aria-label="Topic" value={l.topic} onChange={(e) => patchL(l.id, { topic: e.target.value }, 200)}>
                {TOPICS.map((x) => <option key={x}>{x}</option>)}
              </select>
              <div className="grow">
                <textarea aria-label="Lesson" rows={2} value={l.text} placeholder="What to do differently, or keep doing, on the next bid" onChange={(e) => patchL(l.id, { text: e.target.value })} />
                {l.question && <span className="note">From: {l.question}</span>}
              </div>
              <button className="btn g s" onClick={() => patchL(l.id, { status: l.status === 'retired' ? 'active' : 'retired' }, 200)}>{l.status === 'retired' ? 'Use again' : 'Retire'}</button>
              <button className="x" aria-label="Delete lesson" onClick={() => setLessons(lessons.filter((x) => x.id !== l.id), 200)}><Icon name="trash" size={16} /></button>
            </div>
          ))}
        </div>
      ) : <p className="note">No lessons yet. Read the debrief, or add your own.</p>}
    </div>
  );
}
