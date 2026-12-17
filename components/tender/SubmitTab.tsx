'use client';
import { FINAL_CHECKS } from '@/lib/constants';
import { fromTender } from '@/lib/upkeep';
import { useTender } from './useTender';
import { SubmissionChecklist } from './SubmissionChecklist';
import { DebriefPanel } from './DebriefPanel';

export function SubmitTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  if (!t) return null;
  const ch = t.checks || {};

  function markSubmitted() {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    save({ stage: 'submitted', submitted_at: t!.submitted_at || local }, 200);
    ws.toast('Marked as submitted');
  }

  async function saveBest() {
    const best = (t!.questions || []).filter((x) => x.answer && x.review && Number(x.review.score) >= 7);
    for (const x of best) {
      await ws.saveLibrary({ title: x.title, type: 'answer', tags: [t!.buyer, 'score ' + x.review.score].join(', '), body: x.answer, status: 'draft', review_note: fromTender(t!.buyer) });
    }
    ws.toast(`${best.length} answers saved to the library as drafts to check`);
  }

  return (
    <>
    <SubmissionChecklist id={id} />
    <div className="split">
      <div className="card">
        <h2>Standard final checks</h2>
        {FINAL_CHECKS.map((c, i) => (
          <label key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--line)', color: 'var(--ink)', fontSize: 15, fontWeight: 600 }}>
            <input type="checkbox" checked={!!ch[i]} style={{ width: 22, height: 22, flex: 'none' }} onChange={(e) => save({ checks: { ...ch, [i]: e.target.checked } }, 300)} />
            {c}
          </label>
        ))}
        <div className="f2 mt">
          <div><label>Submitted on</label><input type="datetime-local" value={t.submitted_at || ''} onChange={(e) => save({ submitted_at: e.target.value }, 300)} /></div>
        </div>
        <button className="btn mt" onClick={markSubmitted}>Mark as submitted</button>
      </div>
      <div className="card">
        <h2>Outcome and lessons</h2>
        <div className="f2">
          <div>
            <label>Result</label>
            <select value={t.result || ''} onChange={(e) => { const v = e.target.value as '' | 'won' | 'lost'; save(v ? { result: v, stage: v } : { result: v }, 200); }}>
              <option value="">Pending</option><option value="won">Won</option><option value="lost">Lost</option>
            </select>
          </div>
          <div><label>Quality score received</label><input value={t.quality_score || ''} onChange={(e) => save({ quality_score: e.target.value })} /></div>
          <div><label>Price score received</label><input value={t.price_score || ''} onChange={(e) => save({ price_score: e.target.value })} /></div>
        </div>
        <div className="mt"><label>Buyer feedback</label><textarea rows={4} value={t.feedback || ''} onChange={(e) => save({ feedback: e.target.value })} /></div>
        <div className="mt"><label>Other notes for next time</label><textarea rows={4} value={t.lessons || ''} onChange={(e) => save({ lessons: e.target.value })} /></div>
        <button className="btn g mt" onClick={saveBest}>Save answers scoring 7+ to library</button>
      </div>
    </div>
    <DebriefPanel id={id} />
    </>
  );
}
