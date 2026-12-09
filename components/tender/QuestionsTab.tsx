'use client';
import { useState } from 'react';
import { Q_STATUS, Q_STATUS_NAME } from '@/lib/constants';
import { postJSON, postStream } from '@/lib/aiClient';
import { questionsPct } from '@/lib/metrics';
import type { Question } from '@/lib/types';
import { rid, words } from '@/lib/utils';
import { useTender } from './useTender';
import { Icon } from '../Icon';

const blankQ = (): Question => ({ id: rid(), title: '', weight: '', limit: '', status: 'notstarted', criteria: '', themes: '', facts: '', evidence: [], answer: '', review: {} });

const placeholders = (s?: string) => (String(s || '').match(/\[[^\]\n]{1,60}\]/g) || []).length;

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

  const ready = q.filter((x) => x.status === 'review' || x.status === 'final').length;

  const list = (
    <aside className="card qlist">
      <div className="row"><b>{q.length} {q.length === 1 ? 'question' : 'questions'}</b><span className="note right">{ready} ready</span></div>
      <div className="bar"><i style={{ width: `${questionsPct(q)}%` }} /></div>
      <div className="ql">
        {q.map((x, i) => (
          <button key={x.id || i} className={`qi ${i === si ? 'on' : ''}`} onClick={() => pick(i)}>
            <span className={`dot ${x.status}`} aria-hidden="true" />
            <span className="qt">
              <span className="t">{x.title || 'Untitled question'}</span>
              <span className="m">{x.weight || '?'}% · {Q_STATUS_NAME[x.status] || 'Not started'}</span>
            </span>
          </button>
        ))}
      </div>
      <button className="btn g s" onClick={() => { save({ questions: [...q, blankQ()] }, 200); setSel(q.length); }}><Icon name="plus" size={14} />Add question</button>
      <details className="ai" open={!q.length}>
        <summary><Icon name="spark" size={15} />Extract questions with AI</summary>
        <textarea rows={4} placeholder="Paste the quality questions or evaluation criteria" value={exText} onChange={(e) => setExText(e.target.value)} />
        <button className="btn s" style={{ marginTop: 8 }} onClick={extract} disabled={busyEx || !exText.trim()}>{busyEx ? 'Reading…' : 'Extract questions'}</button>
      </details>
    </aside>
  );

  if (!cur) return <div className="qwork">{list}<div className="card empty qedit">Add the quality questions to start writing.</div></div>;

  const w = words(cur.answer);
  const limit = Number(cur.limit) || 0;
  const over = limit > 0 && w > limit;
  const ph = placeholders(cur.answer);
  const set = (k: keyof Question, v: unknown, d?: number) => setItem('questions', si, k, v, d);

  return (
    <div className="qwork">
      {list}

      <section className="card qedit">
        <div className="qhead">
          <div className="qmeta">
            <label>Weighting %<input type="number" value={cur.weight} onChange={(e) => set('weight', e.target.value === '' ? '' : Number(e.target.value))} /></label>
            <label>Word limit<input type="number" value={cur.limit} onChange={(e) => set('limit', e.target.value === '' ? '' : Number(e.target.value))} /></label>
            <label>Status
              <select value={cur.status} onChange={(e) => set('status', e.target.value, 300)}>{Q_STATUS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            </label>
          </div>
          <label className="sr" htmlFor="qtitle">Question</label>
          <textarea id="qtitle" className="qtitle" rows={2} placeholder="Type or paste the question" value={cur.title} onChange={(e) => set('title', e.target.value)} />
        </div>
        <div className="qtools">
          <button className="btn s" onClick={draft} disabled={drafting}><Icon name="spark" size={15} />{drafting ? 'Drafting…' : 'Draft with AI'}</button>
          {confirmOverwrite && <span className="note">Click again to replace the current answer</span>}
          <button className="btn g s" onClick={copy}><Icon name="copy" size={15} />Copy</button>
          <button className="btn g s" onClick={toLibrary}><Icon name="save" size={15} />Save to library</button>
          <button className="x right" title="Remove question" aria-label="Remove question" onClick={() => { if (!confirmDel) return setConfirmDel(true); setConfirmDel(false); removeItem('questions', si); setSel(Math.max(0, si - 1)); }}>
            {confirmDel ? 'Delete?' : <Icon name="trash" size={17} />}
          </button>
        </div>
        <label className="sr" htmlFor="qanswer">Answer</label>
        <textarea id="qanswer" className="qanswer" value={cur.answer} placeholder="Write the answer here, or draft it with AI from the criteria, themes and evidence." onChange={(e) => set('answer', e.target.value)} readOnly={drafting} />
        <div className="qfoot">
          <b className={over ? 'risk' : ''}>{w} / {limit || '∞'} words</b>
          <div className="bar grow"><i style={{ width: `${limit ? Math.min(100, (w / limit) * 100) : 0}%`, background: over ? 'var(--risk)' : undefined }} /></div>
          {ph > 0 && <span className="warn">{ph} {ph === 1 ? 'placeholder' : 'placeholders'} to fill</span>}
        </div>
      </section>

      <aside className="qside">
        <section className="card">
          <h3>Buyer&apos;s criteria</h3>
          <textarea rows={4} aria-label="Scoring criteria and guidance from the buyer" placeholder="Scoring criteria and guidance from the buyer" value={cur.criteria} onChange={(e) => set('criteria', e.target.value)} />
        </section>
        <section className="card">
          <h3>Win themes and facts</h3>
          <label htmlFor="qthemes">Win themes (comma separated)</label>
          <input id="qthemes" value={cur.themes} placeholder="Local depot, proven KPIs, zero-emission fleet" onChange={(e) => set('themes', e.target.value)} />
          <label htmlFor="qfacts" className="mt">Facts and notes for this answer</label>
          <textarea id="qfacts" rows={3} value={cur.facts} placeholder="Team size, response times, contract examples…" onChange={(e) => set('facts', e.target.value)} />
        </section>
        <section className="card">
          <h3>Evidence from the library</h3>
          <div className="chips">
            {lib.length ? lib.map((x) => {
              const on = (cur.evidence || []).includes(x.id);
              return (
                <button key={x.id} className={`chipb ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set('evidence', on ? cur.evidence.filter((e) => e !== x.id) : [...(cur.evidence || []), x.id], 300)}>
                  {on && <Icon name="check" size={13} />}{x.title}
                </button>
              );
            }) : <span className="note">Your library is empty. Add case studies in the Bid library.</span>}
          </div>
        </section>
        <p className="note">AI drafts follow the criteria, win themes, facts and chosen evidence. It writes [placeholders] where a fact is missing: replace every one before you submit.</p>
      </aside>
    </div>
  );
}
