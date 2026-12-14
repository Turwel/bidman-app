'use client';
import { useState } from 'react';
import type { Clarification, ClarStatus } from '@/lib/types';
import { dedupe, listFiles, readStored, uploadAndRead } from '@/lib/tenderFiles';
import { daysTo, fmtDate, rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { useTender } from './useTender';

type Suggestion = { question: string; why: string; ref: string; source: string };
type Imported = { ref: string; question: string; answer: string; answered_on: string; source: string };

const STATUS: Record<ClarStatus, [string, string]> = {
  draft: ['To send', 'w'],
  asked: ['Waiting for answer', ''],
  answered: ['Answered', 'ok'],
};
const FILTERS = [['all', 'All'], ['draft', 'To send'], ['asked', 'Waiting'], ['answered', 'Answered']] as const;
const todayIso = () => new Date().toISOString().slice(0, 10);
const blank = (x: Partial<Clarification> = {}): Clarification => ({
  id: rid(), question: '', answer: '', status: 'draft', ref: '', asked_on: '', answered_on: '', links: [], source: 'Added by you', ...x,
});

/**
 * Clarification log: questions for the buyer and the buyer's official answers.
 * Answered items feed the AI drafts of the questions they are linked to, or of every question when not linked.
 */
export function ClarificationsTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  const [busy, setBusy] = useState('');
  const [suggest, setSuggest] = useState<Suggestion[] | null>(null);
  if (!t) return null;
  const list = t.clarifications || [];
  const qs = t.questions || [];
  const set = (next: Clarification[], delay = 600) => save({ clarifications: next }, delay);
  const patch = (cid: string, p: Partial<Clarification>, delay?: number) => set(list.map((c) => (c.id === cid ? { ...c, ...p } : c)), delay);
  const count = (s: ClarStatus) => list.filter((c) => c.status === s).length;
  const shown = list.filter((c) => filter === 'all' || c.status === filter);
  const d = daysTo(t.clarify_by);

  async function findSuggestions() {
    setBusy('Finding the tender documents…');
    try {
      const files = await listFiles(id);
      if (!files.length) { setBusy(''); return ws.toast('Upload the tender documents on the Overview tab first'); }
      setBusy(`Reading ${files.length} document${files.length === 1 ? '' : 's'}…`);
      const { results, skipped } = await readStored<Suggestion>('/api/ai/clarifications', 'items', files, { mode: 'suggest' });
      const { fresh } = dedupe(results, (x) => x.question, list.map((c) => c.question));
      setSuggest(fresh);
      ws.toast([fresh.length ? `${fresh.length} questions to consider` : 'Nothing unclear found', skipped.length ? 'Not read: ' + skipped.join('; ') : ''].filter(Boolean).join('. '));
    } catch (e) {
      ws.toast((e as Error).message);
    }
    setBusy('');
  }

  async function importLog(files: File[]) {
    setBusy('Reading the buyer\'s log…');
    try {
      const { results, skipped } = await uploadAndRead<Imported>('/api/ai/clarifications', 'items', id, files, { mode: 'import' });
      const { fresh, dupes } = dedupe(results, (x) => x.question, list.map((c) => c.question));
      if (fresh.length) {
        set([...list, ...fresh.map((x) => blank({
          ref: x.ref, question: x.question, answer: x.answer, source: x.source,
          status: x.answer ? 'answered' : 'asked', answered_on: x.answer ? x.answered_on || todayIso() : '',
        }))], 200);
      }
      ws.toast([
        fresh.length ? `${fresh.length} clarifications added` : results.length ? 'No new clarifications' : 'No clarifications found in that file',
        dupes ? `${dupes} already in the log` : '',
        skipped.length ? 'Not read: ' + skipped.join('; ') : '',
      ].filter(Boolean).join('. '));
    } catch (e) {
      ws.toast('Could not read the file: ' + (e as Error).message);
    }
    setBusy('');
  }

  function addSuggestions(items: Suggestion[]) {
    set([...list, ...items.map((x) => blank({ question: x.question, ref: x.ref, source: 'Suggested by AI from ' + x.source }))], 200);
    setSuggest((s) => (s || []).filter((x) => !items.includes(x)));
  }

  /** Copies every question still to send, numbered, ready to paste into the buyer's portal. */
  async function copyToSend() {
    const todo = list.filter((c) => c.status === 'draft' && c.question.trim());
    if (!todo.length) return ws.toast('No questions to send');
    try {
      await navigator.clipboard.writeText(todo.map((c, i) => `${i + 1}. ${c.question.trim()}`).join('\n\n'));
      ws.toast(`${todo.length} questions copied. Mark them as sent once you submit them.`);
    } catch {
      ws.toast('Copy blocked: select the text and copy manually');
    }
  }

  const markAllSent = () => set(list.map((c) => (c.status === 'draft' && c.question.trim() ? { ...c, status: 'asked', asked_on: c.asked_on || todayIso() } : c)), 200);

  function setStatus(c: Clarification, s: ClarStatus) {
    patch(c.id, {
      status: s,
      asked_on: s !== 'draft' ? c.asked_on || todayIso() : c.asked_on,
      answered_on: s === 'answered' ? c.answered_on || todayIso() : c.answered_on,
    }, 200);
  }

  function setAnswer(c: Clarification, answer: string) {
    const answered = !!answer.trim();
    patch(c.id, {
      answer,
      status: answered ? 'answered' : c.status === 'answered' ? 'asked' : c.status,
      answered_on: answered ? c.answered_on || todayIso() : '',
      asked_on: c.asked_on || (answered ? todayIso() : ''),
    });
  }

  const toggleLink = (c: Clarification, qid: string) =>
    patch(c.id, { links: c.links.includes(qid) ? c.links.filter((x) => x !== qid) : [...c.links, qid] }, 200);

  return (
    <>
      <div className="card mb">
        <div className="row wrap">
          <div className="grow">
            <h2 style={{ margin: 0 }}>Clarifications</h2>
            <p className="note" style={{ margin: '4px 0 0' }}>Questions for the buyer and their official answers. Answered clarifications are given to the AI when it drafts the questions they are linked to, or every question when not linked.</p>
          </div>
          <label className="clar-by">Raise questions by
            <input type="date" value={t.clarify_by || ''} onChange={(e) => save({ clarify_by: e.target.value || null }, 300)} />
            {t.clarify_by && d != null && <span className={`note ${d >= 0 && d <= 3 && count('draft') ? 'warn' : ''}`}>{d < 0 ? 'Closed' : d === 0 ? 'Today' : `${d} days left`}</span>}
          </label>
        </div>
        <div className="row wrap mt">
          <button className="btn s" onClick={findSuggestions} disabled={!!busy}><Icon name="spark" size={15} />{busy || 'Suggest questions from documents'}</button>
          <UploadButton label="Import the buyer's clarification log" busy={!!busy} onFiles={importLog} />
          <button className="btn g s" onClick={() => set([blank(), ...list], 200)}><Icon name="plus" size={14} />Add question</button>
          {count('draft') > 0 && (
            <>
              <span className="right" />
              <button className="btn g s" onClick={copyToSend}><Icon name="copy" size={14} />Copy {count('draft')} to send</button>
              <button className="btn g s" onClick={markAllSent}>Mark all as sent</button>
            </>
          )}
        </div>
      </div>

      {suggest && suggest.length > 0 && (
        <div className="card mb">
          <div className="row"><h3 style={{ margin: 0 }}>Suggested by AI</h3><span className="right" />
            <button className="btn s" onClick={() => addSuggestions(suggest)}>Add all {suggest.length}</button>
            <button className="btn g s" onClick={() => setSuggest(null)}>Dismiss</button>
          </div>
          <p className="note">Check each one against the documents before you send it. Questions are published to every bidder, so keep your approach out of them.</p>
          <ul className="suggest">
            {suggest.map((x, i) => (
              <li key={i}>
                <div className="grow">
                  <b>{x.question}</b>
                  <div className="note">{x.why}{x.ref ? ` · ${x.ref}` : ''}</div>
                </div>
                <button className="btn g s" onClick={() => addSuggestions([x])}>Add</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="row mb">
        <div className="seg" role="tablist" aria-label="Filter clarifications">
          {FILTERS.map(([k, n]) => (
            <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>
              {n}{k !== 'all' ? ` (${count(k)})` : ` (${list.length})`}
            </button>
          ))}
        </div>
      </div>

      {!shown.length && (
        <div className="card empty">
          {list.length ? 'Nothing here.' : 'No clarifications yet. Ask AI to suggest questions from the tender documents, import the buyer\'s published log, or add your own.'}
        </div>
      )}

      {shown.map((c, n) => (
        <section key={c.id} className="card clar">
          <div className="row wrap">
            <span className={`pill ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span>
            <input className="ref" aria-label="Buyer's reference" placeholder="Ref" value={c.ref} onChange={(e) => patch(c.id, { ref: e.target.value })} />
            <span className="note">
              {c.asked_on ? `Sent ${fmtDate(c.asked_on)}` : ''}{c.asked_on && c.answered_on ? ' · ' : ''}{c.answered_on ? `Answered ${fmtDate(c.answered_on)}` : ''}
            </span>
            <span className="right" />
            <select aria-label="Status" value={c.status} onChange={(e) => setStatus(c, e.target.value as ClarStatus)} style={{ width: 'auto' }}>
              {(Object.keys(STATUS) as ClarStatus[]).map((k) => <option key={k} value={k}>{STATUS[k][0]}</option>)}
            </select>
            <button className="x" aria-label="Remove clarification" onClick={() => set(list.filter((x) => x.id !== c.id), 200)}>×</button>
          </div>
          <label htmlFor={`cq${n}`}>Question</label>
          <textarea id={`cq${n}`} rows={2} value={c.question} placeholder="What do you need the buyer to confirm?" onChange={(e) => patch(c.id, { question: e.target.value })} />
          {c.status !== 'draft' && (
            <>
              <label htmlFor={`ca${n}`}>Buyer&apos;s answer</label>
              <textarea id={`ca${n}`} rows={2} value={c.answer} placeholder="Paste the buyer's answer when it arrives" onChange={(e) => setAnswer(c, e.target.value)} />
            </>
          )}
          {qs.length > 0 && (
            <div className="links">
              <span className="note">{c.links.length ? 'Affects:' : 'Affects the whole tender. Or link it to:'}</span>
              {qs.map((q) => {
                const on = c.links.includes(q.id);
                return (
                  <button key={q.id} className={`chipb ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggleLink(c, q.id)} title={q.title}>
                    {on && <Icon name="check" size={13} />}{q.title.length > 40 ? q.title.slice(0, 40) + '…' : q.title || 'Untitled question'}
                  </button>
                );
              })}
            </div>
          )}
          <div className="note src">{c.source}</div>
        </section>
      ))}
    </>
  );
}
