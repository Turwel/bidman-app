'use client';
import { useState } from 'react';
import { CRITERIA } from '@/lib/constants';
import { bidScore, verdict } from '@/lib/metrics';
import { postJSON } from '@/lib/aiClient';
import { useTender } from './useTender';
import { LessonsCard } from './LessonsCard';

export function DecideTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const [busy, setBusy] = useState(false);
  if (!t) return null;
  const s = bidScore(t);
  const [cls, label] = verdict(s);

  async function advice() {
    setBusy(true);
    try {
      const r = await postJSON<{ text: string }>('/api/ai/advice', { tenderId: id });
      save({ ai_advice: r.text }, 300);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="split">
      <div className="card">
        <h2>Scorecard</h2>
        {CRITERIA.map(([k, n, h]) => {
          const v = Number((t.score || {})[k]) || 0;
          return (
            <div className="srow" key={k}>
              <div><b>{n}</b><small>{h}</small></div>
              <div className="bar"><i style={{ width: `${v * 20}%` }} /></div>
              <div className="picks">
                {[1, 2, 3, 4, 5].map((i) => (
                  <button key={i} className={v === i ? 'on' : ''} aria-label={`${n} ${i}`} onClick={() => save({ score: { ...(t.score || {}), [k]: i } }, 300)}>{i}</button>
                ))}
              </div>
              <b style={{ textAlign: 'right' }}>{v || '–'}</b>
            </div>
          );
        })}
      </div>
      <div className="grid" style={{ alignContent: 'start' }}>
        <div className="card">
          <div className="note">TOTAL</div>
          <div className="big">{s} / 30</div>
          <span className={`pill ${cls}`}>{label}</span>
          <p className="note">22+ strong · 18–21 bid with care · under 18 save your time. A missing pass/fail item is an automatic no-bid.</p>
          <div className="row">
            <button className={`btn ${t.decision === 'bid' ? '' : 'g'}`} onClick={() => save({ decision: 'bid', stage: t.stage === 'new' || t.stage === 'qualify' ? 'bid' : t.stage }, 200)}>Bid</button>
            <button className={`btn ${t.decision === 'nobid' ? 'r' : 'g'}`} onClick={() => save({ decision: 'nobid', stage: 'nobid' }, 200)}>No-bid</button>
          </div>
          <div className="mt">
            <label>Reason for the decision</label>
            <textarea rows={3} value={t.decision_note || ''} onChange={(e) => save({ decision_note: e.target.value })} />
          </div>
        </div>
        <div className="ai">
          <h3>AI bid/no-bid advice</h3>
          <p className="note">Reads the scores, notes and tender details and points out risks.</p>
          <button className="btn s" onClick={advice} disabled={busy}>{busy ? 'Thinking…' : 'Get advice'}</button>
          {t.ai_advice && <pre className="out">{t.ai_advice}</pre>}
        </div>
        <LessonsCard id={id} max={6} />
      </div>
    </div>
  );
}
