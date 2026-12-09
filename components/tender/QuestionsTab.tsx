'use client';
import { useState } from 'react';
import { Q_STATUS, Q_STATUS_NAME } from '@/lib/constants';
import { postJSON, postStream } from '@/lib/aiClient';
import type { Question } from '@/lib/types';
import { rid, words } from '@/lib/utils';
import { useTender } from './useTender';

const blankQ = (): Question => ({ id: rid(), title: '', weight: '', limit: '', status: 'notstarted', criteria: '', themes: '', facts: '', evidence: [], answer: '', review: {} });

export function QuestionsTab({ id }: { id: string }) {
  const { t, save, setItem, removeItem, ws } = useTender(id);
  const [sel, setSel] = useState(0);
  const [exText, setExText] = useState('');
  const [busyEx, setBusyEx] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  if (!t) return null;
  const q = t.questions || [];
  const si = Math.max(0, Math.min(sel, q.length - 1));
  const cur = q[si];
  const lib = Object.values(ws.library);

  const pick = (i: number) => { setSel(i); setConfirmOverwrite(false); setConfirmDel(false); };

  async function extract() {
    setBusyEx(true);
    try {
      const r = await postJSON<{ questions: Pick<Question, 'title' | 'weight' | 'limit' | 'criteria'>[] }>('/api/ai/extract-questions', { text: exText });
      save({ questions: [...q, ...r.questions.map((x) => ({ ...blankQ(), ...x }))] }, 200);
      setExText('');
      ws.toast(`${r.questions.length} questions added`);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setBusyEx(false);
  }

  async function draft() {
    if (!cur) return;
    if (cur.answer && !confirmOverwrite) return setConfirmOverwrite(true);
    setConfirmOverwrite(false);
    setDrafting(true);
    const index = si;
    try {
      const text = await postStream('/api/ai/draft', { tenderId: id, question: cur }, (partial) => {
        ws.saveTender(id, { questions: q.map((x, i) => (i === index ? { ...x, answer: partial } : x)) }, 60000);
      });
      save({ questions: q.map((x, i) => (i === index ? { ...x, answer: text, status: x.status === 'notstarted' ? 'drafting' : x.status } : x)) }, 200);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setDrafting(false);
  }

  async function copy() {
    try { await navigator.clipboard.writeText(cur?.answer || ''); ws.toast('Copied'); }
    catch { ws.toast('Copy blocked: select the text and copy manually'); }
  }

  async function toLibrary() {
    if (!cur?.answer) return ws.toast('Write an answer first');
    await ws.saveLibrary({ title: cur.title || 'Answer', type: 'answer', tags: [t!.buyer, cur.themes].filter(Boolean).join(', '), body: cur.answer });
    ws.toast('Saved to library');
  }

  const list = (
    <div>
      <div className="ql">
        {q.map((x, i) => (
          <button key={x.id || i} className={`qi ${i === si ? 'on' : ''}`} onClick={() => pick(i)}>
            <div className="t">{x.title || 'Untitled question'}</div>
            <div className="m">
              <span>{x.weight || '?'}% · {words(x.answer)}/{x.limit || '∞'} words</span>
              <span className={`pill ${x.status === 'final' ? 'ok' : x.status === 'review' ? 'w' : ''}`}>{Q_STATUS_NAME[x.status] || 'Not started'}</span>
            </div>
          </button>
        ))}
        <button className="btn g s" onClick={() => { save({ questions: [...q, blankQ()] }, 200); setSel(q.length); }}>＋ Add question</button>
      </div>
      <div className="ai" style={{ marginTop: 14 }}>
        <h3>Extract questions with AI</h3>
        <textarea rows={4} placeholder="Paste the quality questions / evaluation criteria" value={exText} onChange={(e) => setExText(e.target.value)} />
        <button className="btn s" style={{ marginTop: 8 }} onClick={extract} disabled={busyEx || !exText.trim()}>{busyEx ? 'Reading…' : 'Extract questions'}</button>
      </div>
    </div>
  );

  if (!cur) return <div className="split">{list}<div className="card empty">Add the quality questions to start writing.</div></div>;

  const w = words(cur.answer);
  const limit = Number(cur.limit) || 0;
  const set = (k: keyof Question, v: unknown, d?: number) => setItem('questions', si, k, v, d);

  return (
    <div className="split">
      {list}
      <div className="card">
        <div className="f2">
          <div style={{ gridColumn: '1/-1' }}><label>Question</label><input value={cur.title} onChange={(e) => set('title', e.target.value)} /></div>
          <div><label>Weighting (%)</label><input type="number" value={cur.weight} onChange={(e) => set('weight', e.target.value === '' ? '' : Number(e.target.value))} /></div>
          <div><label>Word limit</label><input type="number" value={cur.limit} onChange={(e) => set('limit', e.target.value === '' ? '' : Number(e.target.value))} /></div>
          <div>
            <label>Status</label>
            <select value={cur.status} onChange={(e) => set('status', e.target.value, 300)}>{Q_STATUS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          </div>
        </div>
        <div className="mt"><label>Scoring criteria and guidance from the buyer</label><textarea rows={3} value={cur.criteria} onChange={(e) => set('criteria', e.target.value)} /></div>
        <div className="f2 mt">
          <div><label>Win themes (comma separated)</label><input value={cur.themes} placeholder="Local depot, proven KPIs, zero-emission fleet" onChange={(e) => set('themes', e.target.value)} /></div>
          <div><label>Facts and notes for this answer</label><input value={cur.facts} placeholder="Team size, response times, contract examples…" onChange={(e) => set('facts', e.target.value)} /></div>
        </div>
        <div className="mt">
          <label>Evidence from the library</label>
          <div className="chips">
            {lib.length ? lib.map((x) => {
              const on = (cur.evidence || []).includes(x.id);
              return (
                <button key={x.id} className={`chipb ${on ? 'on' : ''}`} onClick={() => set('evidence', on ? cur.evidence.filter((e) => e !== x.id) : [...(cur.evidence || []), x.id], 300)}>{x.title}</button>
              );
            }) : <span className="note">Your library is empty. Add case studies in the Bid library.</span>}
          </div>
        </div>
        <div className="mt">
          <div className="row" style={{ marginBottom: 4 }}>
            <label style={{ margin: 0 }}>Answer</label>
            <span className={`wc right ${limit && w > limit ? 'over' : ''}`}>{w} / {limit || '∞'} words</span>
          </div>
          <textarea rows={16} value={cur.answer} onChange={(e) => set('answer', e.target.value)} readOnly={drafting} />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn" onClick={draft} disabled={drafting}>{drafting ? 'Drafting…' : 'Draft with AI'}</button>
          {confirmOverwrite && <span className="note">Click again to replace the current answer</span>}
          <button className="btn g" onClick={copy}>Copy answer</button>
          <button className="btn g" onClick={toLibrary}>Save to library</button>
          <button className="x right" title="Remove question" aria-label="Remove question" onClick={() => { if (!confirmDel) return setConfirmDel(true); setConfirmDel(false); removeItem('questions', si); setSel(Math.max(0, si - 1)); }}>
            {confirmDel ? 'Delete?' : '🗑'}
          </button>
        </div>
        <p className="note">AI drafts follow the criteria, win themes, facts and chosen evidence. It writes [placeholders] where a fact is missing: replace every one before you submit.</p>
      </div>
    </div>
  );
}
