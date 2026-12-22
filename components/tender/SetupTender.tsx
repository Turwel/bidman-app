'use client';
import { useRef, useState } from 'react';
import { postJSON } from '@/lib/aiClient';
import { dedupeSimilar, docKey, readKeys, readStored, sameQuestion, type TenderFile, isImage } from '@/lib/tenderFiles';
import type { Clarification, ComplianceItem, Question, SubmitItem, Task, Tender } from '@/lib/types';
import { rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { useTender } from './useTender';

type DetailKey = 'title' | 'buyer' | 'value' | 'deadline' | 'deadline_time' | 'clarify_by' | 'portal' | 'procedure' | 'weighting' | 'contract_length';
type Found = { details: Partial<Record<DetailKey, string | number>>; facts: string[] };
type Req = { requirement: string; section: string; type: string; evidence: string; src?: string };
type Qn = Pick<Question, 'title' | 'weight' | 'limit' | 'criteria' | 'src'>;
type Sub = Omit<SubmitItem, 'id' | 'done'>;
type Sug = { question: string; ref: string; source: string };

type StepKey = 'details' | 'compliance' | 'questions' | 'checklist' | 'clarify' | 'plan';
type Status = 'wait' | 'run' | 'done' | 'skip' | 'fail';
const STEPS: [StepKey, string][] = [
  ['details', 'Tender details and key facts'],
  ['compliance', 'Compliance requirements'],
  ['questions', 'Quality questions'],
  ['checklist', 'Submission checklist'],
  ['clarify', 'Clarification questions to consider'],
  ['plan', 'Task plan to the deadline'],
];
/** Blank templates and price sheets hold no facts about the tender and only add noise. */
const isTemplate = (f: TenderFile) => /template|blank|\.xlsx?$/i.test(f.name);
/** Main documents first, so the details come from the invitation rather than an annex. */
const rank = (f: TenderFile) => (/invitation|\bitt\b|instruction|tender pack/i.test(f.name) ? 0 : /pric|schedule of works|template|\.xlsx?$/i.test(f.name) ? 2 : 1);
const MAX_CLARIFY = 15;
/** The main documents to read, in order of importance. */
export const mainFiles = (files: TenderFile[]) => files.filter((x) => !isTemplate(x) && !isImage(x.name)).sort((a, b) => rank(a) - rank(b));

/**
 * Takes up to `max` items in turns, one from each document at a time, so every document is heard
 * and the first document (the invitation to tender) leads.
 */
export function fairShare<T extends { source: string }>(items: T[], max: number): T[] {
  const groups = new Map<string, T[]>();
  for (const x of items) groups.set(x.source, [...(groups.get(x.source) || []), x]);
  const lists = Array.from(groups.values());
  const out: T[] = [];
  for (let i = 0; out.length < max && lists.some((l) => l.length > i); i++) {
    for (const l of lists) if (l[i] && out.length < max) out.push(l[i]);
  }
  return out;
}

const DETAIL_KEYS: DetailKey[] = ['title', 'buyer', 'value', 'deadline', 'deadline_time', 'clarify_by', 'portal', 'procedure', 'weighting', 'contract_length'];
const FACTS_HEAD = 'Key facts from the tender documents:';
const empty = (v: unknown) => v === null || v === undefined || v === '' || v === 0;

/**
 * Reads the tender documents once for everything: details, compliance, questions, the submission checklist,
 * clarification questions and a task plan. Only fills what is empty or adds what is new; never replaces existing work.
 */
export function SetupTender({ id, files }: { id: string; files: TenderFile[] }) {
  const { t, ws } = useTender(id);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [state, setState] = useState<Partial<Record<StepKey, [Status, string]>> | null>(null);
  const [running, setRunning] = useState(false);
  if (!t) return null;

  const mark = (k: StepKey, s: Status, note = '') => setState((x) => ({ ...(x || {}), [k]: [s, note] }));
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

  async function run() {
    if (!files.length) return ws.toast('Upload the tender documents first');
    setRunning(true);
    setState(Object.fromEntries(STEPS.map(([k]) => [k, ['wait', '']])));
    const cur = latest.current!;
    const skipped: string[] = [];
    // Documents whose requirements or questions are already listed are not read for them again.
    const forComp = files.filter((f) => !readKeys(cur.compliance).has(docKey(f)));
    const forQs = files.filter((f) => !readKeys(cur.questions).has(docKey(f)));
    const notRead = (list: string[]) => { for (const s of list) if (!skipped.includes(s)) skipped.push(s); };

    // Each step reads every chosen file; the steps run side by side.
    const step = async <T,>(k: StepKey, when: boolean, why: string, job: () => Promise<T>): Promise<T | null> => {
      if (!when) { mark(k, 'skip', why); return null; }
      mark(k, 'run');
      try { return await job(); }
      catch (e) { mark(k, 'fail', (e as Error).message); return null; }
    };

    const [details, comp, qs, subs, sugs] = await Promise.all([
      step('details', true, '', async () => {
        const found: Partial<Record<DetailKey, string | number>> = {};
        const facts: string[] = [];
        for (const f of mainFiles(files)) {
          try {
            const r = await postJSON<Found>('/api/ai/extract-details', { tenderId: id, fileId: f.id });
            for (const k of DETAIL_KEYS) {
              const v = r.details[k];
              // A contract value under £1,000 is a misread figure (a page or lot number), not the value.
              if (k === 'value' && !(Number(v) >= 1000)) continue;
              if (empty(found[k]) && !empty(v)) found[k] = v!;
            }
            for (const x of r.facts || []) if (!facts.includes(x)) facts.push(x);
          } catch (e) { notRead([`${f.name}: ${(e as Error).message}`]); }
        }
        return { found, facts };
      }),
      step('compliance', forComp.length > 0, 'These documents were already read', async () => {
        const r = await readStored<Req>('/api/ai/extract-compliance', 'items', forComp);
        notRead(r.skipped);
        const found = r.results.map((x, i) => ({ ...x, src: r.from[i] }));
        const have = (latest.current!.compliance || []).map((x) => x.req);
        const { fresh } = dedupeSimilar(found, (x) => x.requirement, have);
        if (!fresh.length || !have.length) return fresh;
        const { covered } = await postJSON<{ covered: Record<number, string> }>('/api/ai/compliance-match', { have, found: fresh.map((x) => x.requirement) });
        return fresh.filter((_, i) => !covered[i]);
      }),
      step('questions', cur.kind !== 'package' && forQs.length > 0, cur.kind === 'package' ? 'Subcontract packages have no quality questions' : 'These documents were already read', async () => { const r = await readStored<Qn>('/api/ai/extract-questions', 'questions', forQs); notRead(r.skipped); return r.results.map((x, i) => ({ ...x, src: r.from[i] })); }),
      step('checklist', !(cur.submission_list || []).length, 'Already has a checklist', async () => { const r = await readStored<Sub>('/api/ai/submission-checklist', 'items', files); notRead(r.skipped); return r.results; }),
      step('clarify', !(cur.clarifications || []).length, 'The clarification log already has items', async () => { const r = await readStored<Sug>('/api/ai/clarifications', 'items', mainFiles(files), { mode: 'suggest' }); notRead(r.skipped); return r.results; }),
    ]);

    // Merge into the tender as it is now, so edits made meanwhile are kept.
    const now = latest.current!;
    const patch: Partial<Tender> = {};
    if (details) {
      let n = 0;
      // For a package the documents are mostly the end client's, so their title, buyer, value and dates are not the package's.
      const keys = now.kind === 'package' ? DETAIL_KEYS.filter((k) => ['portal', 'contract_length'].includes(k)) : DETAIL_KEYS;
      for (const k of keys) {
        const v = details.found[k];
        if (!empty(v) && empty(now[k as keyof Tender])) { (patch as Record<string, unknown>)[k] = k === 'value' ? Number(v) || 0 : v; n++; }
      }
      // A new tender starts with a 12:00 default time; when the date comes from the documents, so does the time.
      if (now.kind !== 'package' && patch.deadline && details.found.deadline_time && now.deadline_time !== details.found.deadline_time) { patch.deadline_time = String(details.found.deadline_time); n++; }
      // Key facts are added once; a later run would only reword them.
      const facts = String(now.notes || '').includes(FACTS_HEAD) ? [] : dedupeSimilar(details.facts, (x) => x, []).fresh;
      if (facts.length) patch.notes = [now.notes?.trim(), FACTS_HEAD + '\n' + facts.map((x) => '- ' + x).join('\n')].filter(Boolean).join('\n\n');
      mark('details', 'done', [n ? `${plural(n, 'field')} filled` : '', facts.length ? `${plural(facts.length, 'key fact')} added to the notes` : ''].filter(Boolean).join(', ') || 'Nothing new found');
    }
    if (comp) {
      const { fresh } = dedupeSimilar(comp, (x) => x.requirement, (now.compliance || []).map((x) => x.req));
      if (fresh.length) patch.compliance = [...(now.compliance || []), ...fresh.map((x): ComplianceItem => ({ id: rid(), req: x.requirement, section: x.section, type: x.type || 'Pass/fail', owner: '', evidence: x.evidence, status: 'todo', src: x.src }))];
      mark('compliance', 'done', fresh.length ? `${plural(fresh.length, 'requirement')} added` : 'Nothing new found');
    }
    if (qs) {
      const { fresh } = dedupeSimilar(qs, (x) => x.title, (now.questions || []).map((x) => x.title), sameQuestion);
      if (fresh.length) patch.questions = [...(now.questions || []), ...fresh.map((x): Question => ({ id: rid(), title: x.title, weight: x.weight ?? '', limit: x.limit ?? '', status: 'notstarted', criteria: x.criteria || '', themes: '', facts: '', evidence: [], answer: '', review: {}, src: x.src }))];
      mark('questions', 'done', fresh.length ? `${plural(fresh.length, 'question')} added` : 'Nothing new found');
    }
    if (subs && !(now.submission_list || []).length) {
      const { fresh } = dedupeSimilar(subs, (x) => x.item, []);
      if (fresh.length) patch.submission_list = fresh.map((x) => ({ ...x, id: rid(), done: false }));
      mark('checklist', 'done', fresh.length ? `${plural(fresh.length, 'check')} added` : 'No submission rules found');
    }
    if (sugs && !(now.clarifications || []).length) {
      const fresh = fairShare(dedupeSimilar(sugs, (x) => x.question, []).fresh, MAX_CLARIFY);
      if (fresh.length) patch.clarifications = fresh.map((x): Clarification => ({ id: rid(), question: x.question, answer: '', status: 'draft', ref: x.ref, asked_on: '', answered_on: '', links: [], source: 'Suggested by AI from ' + x.source }));
      mark('clarify', 'done', fresh.length ? `${plural(fresh.length, 'question')} to review before sending` : 'Nothing unclear found');
    }

    try {
      if (Object.keys(patch).length) { ws.saveTender(id, patch, 50); await ws.whenSaved(id); }
      // The plan is built on the server from the saved tender, so it comes last.
      const ready = latest.current!;
      const today = new Date().toISOString().slice(0, 10);
      const tasks = await step('plan', !(ready.tasks || []).length && !!ready.deadline && ready.deadline >= today,
        (ready.tasks || []).length ? 'Already has a plan' : !ready.deadline ? 'No deadline found' : 'The deadline has passed',
        () => postJSON<{ tasks: Task[]; warning: string }>('/api/ai/plan', { tenderId: id }));
      if (tasks) {
        if (tasks.tasks.length) ws.saveTender(id, { tasks: tasks.tasks }, 50);
        mark('plan', 'done', tasks.tasks.length ? `${plural(tasks.tasks.length, 'task')} planned${tasks.warning ? '. ' + tasks.warning : ''}` : 'No tasks returned');
      }
    } catch (e) {
      ws.toast((e as Error).message);
    }
    ws.toast(skipped.length ? 'Set up done. Not read: ' + skipped.join('; ') : 'Set up done. Check each tab before you rely on it.');
    setRunning(false);
  }

  const icon = (s: Status) => (s === 'done' ? <Icon name="check" size={15} /> : s === 'fail' ? <Icon name="alert" size={15} /> : s === 'run' ? <Icon name="clock" size={15} /> : null);
  return (
    <div className="setup mt">
      <div className="row">
        <button className="btn" onClick={run} disabled={running || !files.length}>
          <Icon name="spark" size={16} />{running ? 'Setting up…' : `Set up the whole tender from ${plural(files.length, 'document')}`}
        </button>
        <span className="note">Details, compliance, questions, submission checklist, clarifications and a plan in one go. Only adds what is missing.</span>
      </div>
      {state && (
        <ul className="steps">
          {STEPS.map(([k, label]) => {
            const [s, note] = state[k] || ['wait', ''];
            return (
              <li key={k} className={s}>
                <span className="ic">{icon(s)}</span>
                <b>{label}</b>
                <span className="note">{s === 'run' ? 'Reading…' : s === 'wait' ? 'Waiting' : s === 'skip' ? `Skipped: ${note}` : note}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
