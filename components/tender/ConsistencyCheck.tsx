'use client';
import { useState } from 'react';
import { postJSON } from '@/lib/aiClient';
import { Icon } from '../Icon';
import { useTender } from './useTender';

type Issue = { severity: 'high' | 'medium'; topic: string; problem: string; fix: string; quotes: { questionId: string; title: string; text: string }[] };

/** Compares every answer with the others, and with the buyer's facts, for conflicting figures, names and dates. */
export function ConsistencyCheck({ id }: { id: string }) {
  const { t, ws } = useTender(id);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ issues: Issue[]; checked: number; at: string } | null>(null);
  if (!t) return null;
  const answered = (t.questions || []).filter((q) => String(q.answer || '').trim()).length;

  async function run() {
    setBusy(true);
    try {
      await ws.whenSaved(id);
      const r = await postJSON<{ issues: Issue[]; checked: number }>('/api/ai/consistency', { tenderId: id });
      setRes({ ...r, at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) });
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="card mb">
      <div className="row">
        <h2 style={{ margin: 0 }} className="grow">Consistency across answers</h2>
        <button className="btn s" onClick={run} disabled={busy || answered < 2}><Icon name="spark" size={15} />{busy ? `Reading ${answered} answers…` : res ? 'Check again' : 'Check all answers'}</button>
      </div>
      <p className="note" style={{ margin: '4px 0 0' }}>
        Finds figures, names and dates that differ between answers, such as staff numbers or response times, and answers that conflict with the tender facts or the buyer&apos;s clarifications.
        {answered < 2 ? ' Needs at least two answers.' : ''}
      </p>
      {res && (
        res.issues.length ? (
          <ul className="consist">
            {res.issues.map((x, i) => (
              <li key={i}>
                <div className="row" style={{ gap: 8 }}>
                  <span className={`pill ${x.severity === 'high' ? 'x' : 'w'}`}>{x.severity === 'high' ? 'Conflict' : 'Check'}</span>
                  <b>{x.topic}</b>
                </div>
                <p>{x.problem}</p>
                {x.quotes.map((q, k) => <blockquote key={k}>&ldquo;{q.text}&rdquo;<span className="note"> {q.title}</span></blockquote>)}
                {x.fix && <p className="note">{x.fix}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="ok-line mt"><Icon name="check" size={15} /> No conflicts found across {res.checked} answers.</p>
      )}
      {res && <p className="note">Checked at {res.at}. AI can miss conflicts, so still read the answers side by side before you submit.</p>}
    </div>
  );
}
