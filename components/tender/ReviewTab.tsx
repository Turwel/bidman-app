'use client';
import { useState } from 'react';
import { predictedQuality } from '@/lib/metrics';
import { postJSON } from '@/lib/aiClient';
import type { Review, Tender } from '@/lib/types';
import { words } from '@/lib/utils';
import { useTender } from './useTender';
import { ConsistencyCheck } from './ConsistencyCheck';
import { CoverageCheck } from './CoverageCheck';

export function ReviewTab({ id }: { id: string }) {
  const { t, save, setItem, ws } = useTender(id);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  if (!t) return null;
  const q = t.questions || [];
  const p = predictedQuality(q);
  const reviewed = q.filter((x) => x.review && x.review.score !== undefined && x.review.score !== '').length;

  async function score(indexes: number[], key: string) {
    setBusy((b) => ({ ...b, [key]: true }));
    const base = (ws.tenders[id] as Tender).questions;
    const results: Record<number, Review> = {};
    for (const i of indexes) {
      const question = base[i];
      if (!question || !String(question.answer || '').trim()) continue;
      try {
        results[i] = await postJSON<Review>('/api/ai/review', { question, tenderId: id, buyer: t?.buyer || '' });
        // Save after each answer so progress shows, keeping earlier results in this batch.
        save({ questions: base.map((x, k) => (results[k] ? { ...x, review: results[k] } : x)) }, 200);
      } catch (e) {
        ws.toast('AI error: ' + (e as Error).message);
        break;
      }
    }
    setBusy((b) => ({ ...b, [key]: false }));
  }

  return (
    <>
      <div className="grid mb" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))' }}>
        <div className="card"><div className="note">PREDICTED QUALITY SCORE</div><div className="big" style={{ color: 'var(--acc)' }}>{p != null ? p + '%' : '—'}</div><div className="note">Weighted by each question&apos;s percentage.</div></div>
        <div className="card">
          <div className="note">REVIEWED</div><div className="big">{reviewed}/{q.length}</div>
          <button className="btn s" disabled={busy.all || !q.length} onClick={() => score(q.map((_, i) => i), 'all')}>{busy.all ? 'Scoring…' : 'Score all answers with AI'}</button>
        </div>
      </div>
      <CoverageCheck id={id} />
      <ConsistencyCheck id={id} />
      <div className="card scroll">
        {q.length ? (
          <table>
            <thead><tr><th>Question</th><th style={{ width: 70 }}>Weight</th><th style={{ width: 110 }}>Score /10</th><th>Strengths</th><th>Gaps to fix</th><th style={{ width: 120 }} /></tr></thead>
            <tbody>
              {q.map((x, i) => {
                const r = x.review || {};
                const sc = r.score;
                const has = sc !== undefined && sc !== '';
                const cls = !has ? '' : Number(sc) >= 7 ? 'ok' : Number(sc) >= 5 ? 'w' : 'x';
                return (
                  <tr key={x.id || i}>
                    <td><b>{x.title}</b><div className="note">{words(x.answer)} words</div></td>
                    <td>{x.weight}%</td>
                    <td>
                      <select value={has ? String(sc) : ''} onChange={(e) => setItem('questions', i, 'review', { ...r, score: e.target.value === '' ? '' : Number(e.target.value) }, 300)}>
                        <option value="">—</option>
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                      {cls && <div><span className={`pill ${cls}`} style={{ marginTop: 4 }}>{cls === 'ok' ? 'Good' : cls === 'w' ? 'Improve' : 'Weak'}</span></div>}
                    </td>
                    <td className="note">{(r.strengths || []).join(' · ')}</td>
                    <td className="note">{(r.gaps || []).join(' · ')}</td>
                    <td><button className="btn g s" disabled={busy['r' + i]} onClick={() => score([i], 'r' + i)}>{busy['r' + i] ? 'Scoring…' : 'AI score'}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <div className="empty">Add questions and answers first.</div>}
      </div>
      <p className="note">AI scores are an evaluator-style estimate to find weak spots, not a guarantee of the buyer&apos;s marks.</p>
    </>
  );
}
