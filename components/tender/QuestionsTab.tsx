'use client';
import { useRef, useState } from 'react';
import { Q_STATUS, Q_STATUS_NAME } from '@/lib/constants';
import { postJSON, postStream } from '@/lib/aiClient';
import { questionsPct } from '@/lib/metrics';
import type { Question } from '@/lib/types';
import { fromTender, isApproved } from '@/lib/upkeep';
import { departmentNames, fitsDepartments } from '@/lib/departments';
import { fillCompany } from '@/lib/bidder';
import { MARKER, PLACEHOLDER, rid, stripMarkers, words } from '@/lib/utils';
import { useTender } from './useTender';
import { LessonsCard } from './LessonsCard';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { dedupeSimilar, readKeys, readStored, sameQuestion, uploadAndRead, type TenderFile } from '@/lib/tenderFiles';
import { StoredDocs } from './StoredDocs';
import { AnswerHistory } from './AnswerHistory';
import { saveVersion, type AnswerVersion } from '@/lib/versions';
import { answeredFor } from '@/lib/clarify';
import { useRouter } from 'next/navigation';

type EditMode = 'shorten' | 'fit' | 'persuasive' | 'criteria' | 'proofread' | 'custom';
const EDITS: [EditMode, string][] = [['shorten', 'Shorten'], ['fit', 'Fit to limit'], ['persuasive', 'More persuasive'], ['criteria', 'Match the criteria'], ['proofread', 'Proofread']];
/** An AI edit waiting for the writer to accept it. `before` is the answer it was made from. */
type Proposal = { qid: string; text: string; start: number; end: number; whole: boolean; before: string; label: string };

const blankQ = (): Question => ({ id: rid(), title: '', weight: '', limit: '', status: 'notstarted', criteria: '', themes: '', facts: '', evidence: [], answer: '', review: {} });

const placeholders = (s?: string) => (stripMarkers(s).match(PLACEHOLDER) || []).length;
type Match = { id: string; score: number; reason: string };
type Review = { score?: number | ''; strengths?: string[]; gaps?: string[] };

export function QuestionsTab({ id }: { id: string }) {
  const { t, save, setItem, removeItem, ws } = useTender(id);
  const [sel, setSel] = useState(0);
  const [exText, setExText] = useState('');
  const [busyEx, setBusyEx] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [matches, setMatches] = useState<Record<string, Match[]>>({});
  const [matching, setMatching] = useState(false);
  const [checking, setChecking] = useState(false);
  const [histKey, setHistKey] = useState(0);
  const [bulk, setBulk] = useState<{ done: number; total: number; title: string } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const stopBulk = useRef(false);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const [selRange, setSelRange] = useState<[number, number]>([0, 0]);
  const [editing, setEditing] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [instruction, setInstruction] = useState('');
  const router = useRouter();
  if (!t) return null;
  const q = t.questions || [];
  const si = Math.max(0, Math.min(sel, q.length - 1));
  const cur = q[si];
  // This department's items and the whole company's first; another department's can still be ticked by hand.
  const fits = (x: { departments?: string[] }) => fitsDepartments(x.departments, t?.departments);
  const lib = Object.values(ws.library).filter(isApproved).sort((a, b) => Number(fits(b)) - Number(fits(a)));

  const pick = (i: number) => { setSel(i); setConfirmOverwrite(false); setConfirmDel(false); setProposal(null); setSelRange([0, 0]); };

  async function extract() {
    setBusyEx(true);
    try {
      const r = await postJSON<{ questions: Pick<Question, 'title' | 'weight' | 'limit' | 'criteria'>[] }>('/api/ai/extract-questions', { text: exText });
      const { fresh, dupes } = dedupeSimilar(r.questions, (x) => x.title, q.map((x) => x.title), sameQuestion);
      if (fresh.length) save({ questions: [...q, ...fresh.map((x) => ({ ...blankQ(), ...x }))] }, 200);
      setExText('');
      ws.toast(`${fresh.length} questions added${dupes ? `. ${dupes} already listed, left out` : ''}`);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setBusyEx(false);
  }

  async function extractFiles(files: File[] | TenderFile[]) {
    setBusyEx(true);
    try {
      type Found = Pick<Question, 'title' | 'weight' | 'limit' | 'criteria'>;
      const stored = files.length > 0 && 'tender_id' in files[0];
      const { results: read, from, skipped } = stored
        ? await readStored<Found>('/api/ai/extract-questions', 'questions', files as TenderFile[])
        : await uploadAndRead<Found>('/api/ai/extract-questions', 'questions', id, files as File[], {}, readKeys(q));
      const results = read.map((x, i) => ({ ...x, src: from[i] }));
      const { fresh, dupes } = dedupeSimilar(results, (x) => x.title, q.map((x) => x.title), sameQuestion);
      if (fresh.length) save({ questions: [...q, ...fresh.map((x) => ({ ...blankQ(), ...x }))] }, 200);
      ws.toast([
        fresh.length ? `${fresh.length} questions added` : results.length ? 'No new questions' : 'No questions found',
        dupes ? `${dupes} already listed, left out` : '',
        skipped.length ? 'Not read: ' + skipped.join('; ') : '',
      ].filter(Boolean).join('. '));
    } catch (e) {
      ws.toast('Could not read the files: ' + (e as Error).message);
    }
    setBusyEx(false);
  }

  /**
   * The evidence for a new draft: what is chosen, or the library items AI rates 60 or more when none is.
   * Another department's items make way for this department's, unless they were ticked by hand.
   */
  async function evidenceFor(x: Question): Promise<string[]> {
    const chosen = x.evidence || [];
    const keep = chosen.filter((e) => x.picked?.includes(e) || (ws.library[e] && fits(ws.library[e])));
    if (!lib.length || (chosen.length && keep.length === chosen.length)) return chosen;
    const r = await postJSON<{ matches: Match[] }>('/api/ai/match-library', { question: x, departments: t?.departments });
    const found = r.matches.filter((m) => m.score >= 60 && ws.library[m.id]).map((m) => m.id);
    return Array.from(new Set([...keep, ...found])).slice(0, Math.max(5, keep.length));
  }

  /**
   * Drafts every question that has no answer yet, one after another.
   */
  async function draftAll() {
    const todo = q.map((x, i) => ({ x, i })).filter(({ x }) => x.title?.trim() && !x.answer?.trim());
    if (!todo.length) return ws.toast('Every question already has an answer');
    if (!confirmAll) return setConfirmAll(true);
    setConfirmAll(false);
    stopBulk.current = false;
    let qs = [...q];
    let done = 0;
    const failed: string[] = [];
    for (const { i } of todo) {
      if (stopBulk.current) break;
      const base = qs[i];
      setBulk({ done, total: todo.length, title: base.title });
      try {
        const withEv = { ...base, evidence: await evidenceFor(base) };
        const text = fillCompany(await postStream('/api/ai/draft', { tenderId: id, question: withEv }, () => undefined));
        qs = qs.map((y, j) => (j === i ? { ...withEv, answer: text, status: y.status === 'notstarted' ? 'drafting' : y.status } : y));
        save({ questions: qs }, 200);
        await snapshot({ ...withEv, answer: text }, 'AI draft (all questions)');
        done++;
      } catch (e) {
        failed.push(`${base.title}: ${(e as Error).message}`);
      }
    }
    setBulk(null);
    ws.toast([`${done} of ${todo.length} drafted`, stopBulk.current ? 'stopped' : '', failed.length ? 'Not drafted: ' + failed.join('; ') : ''].filter(Boolean).join('. '));
  }

  /** Saves a version without blocking the writer. Problems show as a toast. */
  async function snapshot(x: Question, reason: string) {
    try { await saveVersion(id, x, reason); setHistKey((k) => k + 1); }
    catch (e) { ws.toast((e as Error).message); }
  }

  async function draft() {
    if (!cur) return;
    if (cur.answer && !confirmOverwrite) return setConfirmOverwrite(true);
    setConfirmOverwrite(false);
    setDrafting(true);
    const index = si;
    if (cur.answer?.trim()) await snapshot(cur, 'Before AI draft');
    try {
      const withEv = { ...cur, evidence: await evidenceFor(cur) };
      const text = fillCompany(await postStream('/api/ai/draft', { tenderId: id, question: withEv }, (partial) => {
        ws.saveTender(id, { questions: q.map((x, i) => (i === index ? { ...x, evidence: withEv.evidence, answer: partial } : x)) }, 60000);
      }));
      save({ questions: q.map((x, i) => (i === index ? { ...x, evidence: withEv.evidence, answer: text, status: x.status === 'notstarted' ? 'drafting' : x.status } : x)) }, 200);
      await snapshot({ ...withEv, answer: text }, 'AI draft');
      const out = (cur.evidence || []).filter((e) => !withEv.evidence.includes(e)).length;
      if (out) ws.toast(`Drafted with this department's evidence: ${out} ${out === 1 ? 'item' : 'items'} from another department replaced`);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setDrafting(false);
  }

  /** Asks AI to edit the selected text, or the whole answer when nothing is selected. Shows the result for approval. */
  async function aiEdit(mode: EditMode, label: string) {
    if (!cur?.answer?.trim()) return ws.toast('Write or draft an answer first');
    const answer = cur.answer;
    const [a, b] = selRange[1] > selRange[0] ? selRange : [0, answer.length];
    const whole = a === 0 && b === answer.length;
    const text = answer.slice(a, b);
    const lim = Number(cur.limit) || 0;
    const outside = words(stripMarkers(answer.slice(0, a) + ' ' + answer.slice(b)));
    const target = lim ? Math.round(lim * 0.95) - outside : 0;
    if (mode === 'fit' && (!lim || target < 10)) return ws.toast(lim ? 'The rest of the answer already uses the word limit: select more text' : 'Set a word limit first');
    if (mode === 'custom' && !instruction.trim()) return ws.toast('Say what to change');
    setEditing(label);
    try {
      const r = await postJSON<{ text: string }>('/api/ai/rewrite', { question: cur, text, mode, instruction, whole, target });
      setProposal({ qid: cur.id, text: whole ? r.text : r.text.trim(), start: a, end: b, whole, before: answer, label });
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setEditing('');
  }

  async function acceptEdit() {
    if (!cur || !proposal) return;
    if (cur.answer !== proposal.before) { setProposal(null); return ws.toast('The answer changed while AI was editing it. Run the edit again.'); }
    const next = proposal.whole ? proposal.text : cur.answer.slice(0, proposal.start) + proposal.text + cur.answer.slice(proposal.end);
    await snapshot(cur, 'Before AI edit: ' + proposal.label.toLowerCase());
    setItem('questions', si, 'answer', next, 300);
    setProposal(null);
    setSelRange([0, 0]);
    setInstruction('');
  }

  async function copy() {
    try { await navigator.clipboard.writeText(fillCompany(stripMarkers(cur?.answer))); ws.toast('Copied without source markers'); }
    catch { ws.toast('Copy blocked: select the text and copy manually'); }
  }

  async function toLibrary() {
    if (!cur?.answer) return ws.toast('Write an answer first');
    await ws.saveLibrary({ title: cur.title || 'Answer', type: 'answer', departments: t!.departments || [], tags: [t!.buyer, cur.themes].filter(Boolean).join(', '), body: stripMarkers(cur.answer), status: 'draft', review_note: fromTender(t!.buyer) });
    ws.toast('Saved to the library as a draft to check');
  }

  async function findMatches() {
    if (!cur) return;
    setMatching(true);
    try {
      const r = await postJSON<{ matches: Match[] }>('/api/ai/match-library', { question: cur, departments: t?.departments });
      setMatches((m) => ({ ...m, [cur.id]: r.matches }));
      if (!r.matches.length) ws.toast('No strong matches in the library');
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setMatching(false);
  }

  async function checkAnswer() {
    if (!cur?.answer?.trim()) return ws.toast('Write or draft an answer first');
    setChecking(true);
    try {
      const r = await postJSON<Review>('/api/ai/review', { question: cur, tenderId: id, buyer: t?.buyer || '' });
      setItem('questions', si, 'review', r, 300);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setChecking(false);
  }

  async function restore(v: AnswerVersion) {
    if (!cur) return;
    await snapshot(cur, 'Before restoring an earlier version');
    setItem('questions', si, 'answer', v.answer, 300);
    ws.toast('Earlier version restored');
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
      {bulk ? (
        <div className="bulk">
          <b>Drafting {bulk.done + 1} of {bulk.total}</b>
          <span className="note">{bulk.title}</span>
          <div className="bar"><i style={{ width: `${Math.round((bulk.done / bulk.total) * 100)}%` }} /></div>
          <span className="note">Keep this tab open and avoid editing until it finishes.</span>
          <button className="linkbtn" onClick={() => { stopBulk.current = true; }}>Stop after this one</button>
        </div>
      ) : (() => {
        const open = q.filter((x) => x.title?.trim() && !x.answer?.trim()).length;
        return open > 1 ? (
          <button className="btn s" onClick={draftAll} disabled={drafting} title="Draft every question that has no answer, picking library evidence where none is chosen">
            <Icon name="spark" size={14} />{confirmAll ? `Click again to draft ${open}` : `Draft all ${open} open`}
          </button>
        ) : null;
      })()}
      <details className="ai" open={!q.length}>
        <summary><Icon name="spark" size={15} />Extract questions with AI</summary>
        <StoredDocs done={readKeys(q)} id={id} busy={busyEx} label="Extract from ticked" onRead={extractFiles} />
        <UploadButton label="Upload other files" busy={busyEx} onFiles={extractFiles} />
        <p className="note" style={{ margin: '8px 0' }}>Or paste the text:</p>
        <textarea rows={4} placeholder="Paste the quality questions or evaluation criteria" value={exText} onChange={(e) => setExText(e.target.value)} />
        <button className="btn s" style={{ marginTop: 8 }} onClick={extract} disabled={busyEx || !exText.trim()}>{busyEx ? 'Reading…' : 'Extract questions'}</button>
      </details>
    </aside>
  );

  if (!cur) return <div className="qwork">{list}<div className="card empty qedit">Add the quality questions to start writing.</div></div>;

  const w = words(stripMarkers(cur.answer));
  const limit = Number(cur.limit) || 0;
  const over = limit > 0 && w > limit;
  const ph = placeholders(cur.answer);
  const set = (k: keyof Question, v: unknown, d?: number) => setItem('questions', si, k, v, d);
  const evidence = cur.evidence || [];
  const toggleEvidence = (eid: string) => {
    const flip = (list: string[], on: boolean) => (on ? [...list.filter((e) => e !== eid), eid] : list.filter((e) => e !== eid));
    const on = !evidence.includes(eid);
    save({ questions: q.map((x, i) => (i === si ? { ...x, evidence: flip(evidence, on), picked: flip(x.picked || [], on) } : x)) }, 300);
  };
  const others = evidence.filter((e) => ws.library[e] && !fits(ws.library[e]) && !cur.picked?.includes(e)).length;
  const used = Array.from(new Set(Array.from(String(cur.answer || '').matchAll(MARKER)).map((m) => Number(m[1])))).sort((a, b) => a - b);
  const curMatches = matches[cur.id];
  const rv = (cur.review || {}) as Review;
  const hasReview = rv.score !== undefined && rv.score !== '';
  const hasSel = selRange[1] > selRange[0] && selRange[1] <= (cur.answer || '').length;
  const selWords = hasSel ? words(stripMarkers(cur.answer.slice(selRange[0], selRange[1]))) : 0;
  const clar = answeredFor(t, cur.id);
  const openClar = (t.clarifications || []).filter((c) => c.status !== 'answered' && (!c.links?.length || c.links.includes(cur.id))).length;

  return (
    <div className="qwork">
      {list}

      <section className="card qedit">
        <div className="qhead">
          <div className="qmeta">
            <label>Weighting %<input type="number" value={cur.weight} onChange={(e) => set('weight', e.target.value === '' ? '' : Number(e.target.value))} /></label>
            <label>Word limit<input type="number" value={cur.limit} onChange={(e) => set('limit', e.target.value === '' ? '' : Number(e.target.value))} /></label>
            <label>Status
              <select value={cur.status} onChange={(e) => {
                const v = e.target.value as Question['status'];
                set('status', v, 300);
                if (v === 'review' || v === 'final') snapshot({ ...cur, status: v }, `Marked ${Q_STATUS_NAME[v].toLowerCase()}`);
              }}>{Q_STATUS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
            </label>
          </div>
          <label className="sr" htmlFor="qtitle">Question</label>
          <textarea id="qtitle" className="qtitle" rows={2} placeholder="Type or paste the question" value={cur.title} onChange={(e) => set('title', e.target.value)} />
        </div>
        <div className="qtools">
          <button className="btn s" onClick={draft} disabled={drafting}><Icon name="spark" size={15} />{drafting ? 'Drafting…' : 'Draft with AI'}</button>
          {confirmOverwrite && <span className="note">Click again to replace the current answer</span>}
          <button className="btn g s" onClick={copy}><Icon name="copy" size={15} />Copy</button>
          <button className="btn g s" onClick={toLibrary}><Icon name="library" size={15} />Save to library</button>
          <button className="btn g s" onClick={() => snapshot(cur, 'Saved by you').then(() => ws.toast('Version saved'))} disabled={drafting || !cur.answer?.trim()}><Icon name="save" size={15} />Save version</button>
          <button className="x right" title="Remove question" aria-label="Remove question" onClick={() => { if (!confirmDel) return setConfirmDel(true); setConfirmDel(false); removeItem('questions', si); setSel(Math.max(0, si - 1)); }}>
            {confirmDel ? 'Delete?' : <Icon name="trash" size={17} />}
          </button>
        </div>
        {cur.answer?.trim() && !drafting && (
          <div className="improve">
            <span className="note">{hasSel ? `Improve the selected ${selWords} ${selWords === 1 ? 'word' : 'words'}:` : 'Improve the whole answer, or select a part first:'}</span>
            {EDITS.map(([m, n]) => (
              <button key={m} className="chipb" onClick={() => aiEdit(m, n)} disabled={!!editing || !!proposal || (m === 'fit' && !over && !hasSel)} title={m === 'fit' && !limit ? 'Set a word limit first' : undefined}>
                {editing === n ? 'Working…' : n}
              </button>
            ))}
            <input aria-label="Tell AI what to change" placeholder="Or tell AI what to change, such as Add a short summary at the start" value={instruction} onChange={(e) => setInstruction(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') aiEdit('custom', 'Your instruction'); }} disabled={!!editing || !!proposal} />
            <button className="btn g s" onClick={() => aiEdit('custom', 'Your instruction')} disabled={!!editing || !!proposal || !instruction.trim()}>{editing === 'Your instruction' ? 'Working…' : 'Apply'}</button>
          </div>
        )}
        {proposal && proposal.qid === cur.id && (() => {
          const oldW = words(stripMarkers(proposal.before.slice(proposal.start, proposal.end)));
          const newW = words(stripMarkers(proposal.text));
          return (
            <div className="proposal">
              <div className="row"><b>{proposal.label}: suggested {proposal.whole ? 'answer' : 'replacement for the selected text'}</b><span className="note right">{oldW} → {newW} words</span></div>
              <div className="txt">{proposal.text}</div>
              <div className="row">
                <button className="btn s" onClick={acceptEdit}><Icon name="check" size={14} />Replace</button>
                <button className="btn g s" onClick={() => setProposal(null)}>Discard</button>
                <span className="note">The current answer is saved in the version history first.</span>
              </div>
            </div>
          );
        })()}
        <label className="sr" htmlFor="qanswer">Answer</label>
        <textarea id="qanswer" ref={answerRef} className="qanswer" value={cur.answer} placeholder="Write the answer here, or draft it with AI from the criteria, themes and evidence." onChange={(e) => { set('answer', e.target.value); setSelRange([0, 0]); }} onSelect={(e) => { const el = e.currentTarget; setSelRange([el.selectionStart, el.selectionEnd]); }} readOnly={drafting || !!proposal} />
        <div className="qfoot">
          <b className={over ? 'risk' : ''}>{w} / {limit || '∞'} words</b>
          <div className="bar grow"><i style={{ width: `${limit ? Math.min(100, (w / limit) * 100) : 0}%`, background: over ? 'var(--risk)' : undefined }} /></div>
          {ph > 0 && <span className="warn">{ph} {ph === 1 ? 'placeholder' : 'placeholders'} to fill</span>}
        </div>
        {used.length > 0 && (
          <div className="sources">
            <b>Sources</b>
            {used.map((n) => {
              const item = ws.library[evidence[n - 1]];
              return <span key={n} className={item ? '' : 'risk'}>[E{n}] {item ? item.title : 'not in the chosen evidence: check this claim'}</span>;
            })}
            <span className="note">Markers are removed when you copy or export.</span>
          </div>
        )}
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
        {(clar.length > 0 || openClar > 0) && (
          <section className="card">
            <div className="row"><h3 style={{ margin: 0 }}>Buyer clarifications</h3><span className="note right">{clar.length} answered</span></div>
            {clar.length > 0 && (
              <ul className="qclar">
                {clar.slice(0, 4).map((c) => <li key={c.id}><b>{c.question.length > 90 ? c.question.slice(0, 90) + '…' : c.question}</b><br /><span className="note">{c.answer.length > 160 ? c.answer.slice(0, 160) + '…' : c.answer}</span></li>)}
              </ul>
            )}
            <p className="note" style={{ margin: '6px 0' }}>{clar.length ? 'AI drafts follow these answers. ' : ''}{openClar ? `${openClar} still waiting or not sent.` : ''}</p>
            <button className="linkbtn" onClick={() => router.replace(`/tenders/${id}?tab=clarify`, { scroll: false })}>Open the clarification log</button>
          </section>
        )}
        <LessonsCard id={id} about={`${cur.title} ${cur.criteria}`} max={4} title="Lessons for this question" />
        <section className="card">
          <div className="row"><h3 style={{ margin: 0 }}>Answer check</h3>{hasReview && <span className="score right">{Number(rv.score) * 10}</span>}</div>
          <p className="note" style={{ margin: '4px 0 10px' }}>How well the answer meets the buyer&apos;s criteria, scored as a strict evaluator would.</p>
          {hasReview && (
            <ul className="checks">
              {(rv.strengths || []).map((x, i) => <li key={'s' + i} className="ok"><Icon name="check" size={15} />{x}</li>)}
              {(rv.gaps || []).map((x, i) => <li key={'g' + i} className="gap"><Icon name="alert" size={15} />{x}</li>)}
            </ul>
          )}
          <button className="btn g s" onClick={checkAnswer} disabled={checking || drafting}><Icon name="spark" size={14} />{checking ? 'Checking…' : hasReview ? 'Check again' : 'Check answer'}</button>
        </section>
        <section className="card">
          <div className="row"><h3 style={{ margin: 0 }}>Evidence</h3><span className="note right">{evidence.length} chosen</span></div>
          {evidence.length > 0 && (
            <div className="chips" style={{ margin: '10px 0' }}>
              {evidence.map((eid, i) => ws.library[eid] && (
                <button key={eid} className="chipb on" aria-pressed="true" title="Remove from evidence" onClick={() => toggleEvidence(eid)}>[E{i + 1}] {ws.library[eid].title}{!fits(ws.library[eid]) && <span className="note"> ({departmentNames(ws.library[eid].departments)})</span>}</button>
              ))}
            </div>
          )}
          {others > 0 && <p className="note">{others === 1 ? '1 item belongs' : `${others} items belong`} to another department. Draft with AI replaces {others === 1 ? 'it' : 'them'} with this department&apos;s items. To keep one, remove it and tick it again below.</p>}
          <button className="btn g s" style={{ marginTop: 10 }} onClick={findMatches} disabled={matching || !lib.length}><Icon name="search" size={14} />{matching ? 'Searching the library…' : 'Suggest from library'}</button>
          {curMatches && curMatches.length > 0 && (
            <div className="matches">
              {curMatches.map((m) => {
                const item = ws.library[m.id];
                if (!item) return null;
                const on = evidence.includes(m.id);
                return (
                  <div key={m.id} className={`match ${on ? 'on' : ''}`}>
                    <div className="row"><span className="note">{item.type}</span><b className="right">{m.score}% match</b></div>
                    <b>{item.title}</b>
                    {m.reason && <span className="note">{m.reason}</span>}
                    <button className={`btn s ${on ? '' : 'g'}`} onClick={() => toggleEvidence(m.id)}>{on ? <><Icon name="check" size={14} />Added</> : 'Use as evidence'}</button>
                  </div>
                );
              })}
            </div>
          )}
          {lib.length ? (
            <details className="all-lib">
              <summary>All library items ({lib.length})</summary>
              <div className="chips">
                {lib.map((x) => {
                  const on = evidence.includes(x.id);
                  return <button key={x.id} className={`chipb ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggleEvidence(x.id)}>{on && <Icon name="check" size={13} />}{x.title}{!fits(x) && <span className="note"> ({departmentNames(x.departments)})</span>}</button>;
                })}
              </div>
            </details>
          ) : <p className="note">Your library is empty. Add case studies in the Bid library.</p>}
        </section>
        <AnswerHistory tenderId={id} questionId={cur.id} refresh={histKey} onRestore={restore} />
        <p className="note">AI drafts follow the criteria, win themes, facts and chosen evidence. It writes [placeholders] where a fact is missing: replace every one before you submit.</p>
      </aside>
    </div>
  );
}
