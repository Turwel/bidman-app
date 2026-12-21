'use client';
import { useRef, useState } from 'react';
import { postJSON } from '@/lib/aiClient';
import type { ComplianceItem, Cover, CoverStatus, Tender } from '@/lib/types';
import { fmtDate } from '@/lib/utils';
import { Icon } from '../Icon';
import { useTender } from './useTender';

export const COVER_LABEL: Record<CoverStatus, [string, string]> = {
  covered: ['Covered', 'ok'],
  partial: ['Partly covered', 'w'],
  missing: ['Not covered', 'x'],
  unwritten: ['Answer not written', ''],
  document: ['Met by a document', ''],
};

/** The coverage result of one requirement, as a small label. */
export function CoverPill({ cover, question }: { cover?: Cover; question?: string }) {
  if (!cover) return <span className="note">Not checked</span>;
  const [label, cls] = COVER_LABEL[cover.status];
  return (
    <span className="cover" title={[question && `Question: ${question}`, cover.note].filter(Boolean).join('\n')}>
      <span className={`pill ${cls}`}>{label}</span>
      {question && cover.status !== 'document' && <span className="note">{question}</span>}
    </span>
  );
}

const ORDER: CoverStatus[] = ['missing', 'partial', 'unwritten', 'covered', 'document'];

/**
 * Checks every compliance requirement against the written answers and keeps the result on the requirement,
 * so the matrix, this summary and the answer drafts all use it.
 */
export function CoverageCheck({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [busy, setBusy] = useState(false);
  if (!t) return null;

  const reqs = (t.compliance || []).filter((c) => c.req.trim() && c.status !== 'na');
  const qs = t.questions || [];
  const titleOf = (qid: string) => qs.find((q) => q.id === qid)?.title || '';
  const checked = reqs.filter((c) => c.cover);
  const count = (s: CoverStatus) => checked.filter((c) => c.cover!.status === s).length;
  const last = checked.reduce((m, c) => (c.cover!.at > m ? c.cover!.at : m), '');

  // Gaps grouped by the question that should meet them; requirements no question asks for come last.
  const gaps = checked.filter((c) => c.cover!.status === 'missing' || c.cover!.status === 'partial');
  const groups = new Map<string, ComplianceItem[]>();
  for (const c of gaps) groups.set(c.cover!.q, [...(groups.get(c.cover!.q) || []), c]);
  const groupList = Array.from(groups.entries()).sort(([a], [b]) => (a ? 0 : 1) - (b ? 0 : 1));
  const waiting = new Map<string, number>();
  for (const c of checked) if (c.cover!.status === 'unwritten') waiting.set(c.cover!.q, (waiting.get(c.cover!.q) || 0) + 1);

  /** Places a requirement in a question by hand; later checks keep it there. */
  function link(reqId: string, qid: string) {
    const q = qs.find((x) => x.id === qid);
    if (!q) return;
    const now = latest.current!;
    const written = !!String(q.answer || '').trim();
    save({
      compliance: (now.compliance || []).map((c) => (c.id === reqId
        ? { ...c, cover: { status: written ? 'missing' : 'unwritten', q: qid, note: written ? 'Linked by hand; check again to judge the answer' : 'Linked by hand', at: new Date().toISOString(), manual: true } }
        : c)),
    }, 50);
    ws.toast(`Linked to ${q.title}`);
  }

  async function run() {
    setBusy(true);
    try {
      await ws.whenSaved(id);
      const r = await postJSON<{ results: (Cover & { id: string })[]; checked: number; missingFromReply: number }>('/api/ai/coverage', { tenderId: id });
      const by = new Map(r.results.map(({ id: rid, ...cover }) => [rid, cover]));
      const now = latest.current!;
      save({ compliance: (now.compliance || []).map((c) => (by.has(c.id) ? { ...c, cover: by.get(c.id) } : c)) }, 50);
      ws.toast(r.missingFromReply ? `${r.results.length} of ${r.checked} requirements checked; run again for the rest` : `${r.checked} requirements checked`);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setBusy(false);
  }

  const total = checked.length || 1;
  return (
    <div className="card mb cov">
      <div className="row">
        <h2 style={{ margin: 0 }} className="grow">Requirement coverage</h2>
        <button className="btn s" onClick={run} disabled={busy || !reqs.length || !qs.length}>
          <Icon name="spark" size={15} />{busy ? `Checking ${reqs.length} requirements…` : checked.length ? 'Check again' : 'Check coverage'}
        </button>
      </div>
      <p className="note" style={{ margin: '4px 0 0' }}>
        Matches every compliance requirement to the question that should meet it and checks whether that answer does. Requirements met by forms or documents are set aside. Drafts then cover the requirements of their question.
        {!qs.length ? ' Add the tender questions first.' : !reqs.length ? ' Add the compliance requirements first.' : ''}
        {busy ? ' This takes about a minute.' : ''}
      </p>

      {checked.length > 0 && (
        <>
          <div className="cov-bar" aria-hidden="true">
            {ORDER.map((s) => count(s) > 0 && <i key={s} className={`cv-${s}`} style={{ width: `${(count(s) / total) * 100}%` }} />)}
          </div>
          <div className="cov-key">
            {ORDER.map((s) => (
              <span key={s}><i className={`cv-${s}`} />{COVER_LABEL[s][0]} <b>{count(s)}</b></span>
            ))}
            <span className="note right">Checked {fmtDate(last)}{checked.length < reqs.length ? ` · ${reqs.length - checked.length} new since` : ''}</span>
          </div>

          {groupList.length > 0 ? (
            <div className="cov-gaps">
              {groupList.map(([qid, list]) => (
                <div key={qid || 'none'} className="cov-group">
                  <h3>{qid ? titleOf(qid) || 'A removed question' : 'No question asks for these'}<span className="note"> · {list.length} to fix</span></h3>
                  <ul>
                    {list.map((c) => (
                      <li key={c.id}>
                        <span className={`pill ${COVER_LABEL[c.cover!.status][1]}`}>{COVER_LABEL[c.cover!.status][0]}</span>
                        <span className="grow"><b>{c.req}</b>{c.cover!.note && <span className="note"> {c.cover!.note}</span>}</span>
                        {!qid && (
                          <select className="cov-link" aria-label="Link to a question" value="" onChange={(e) => link(c.id, e.target.value)}>
                            <option value="">Link to a question…</option>
                            {qs.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
                          </select>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p className="note mt">{count('unwritten') ? 'No gaps in the answers written so far.' : 'Every requirement is covered or met by a document.'}</p>
          )}

          {waiting.size > 0 && (
            <details className="mt">
              <summary>{count('unwritten')} requirements wait for answers not written yet</summary>
              <ul className="cov-wait">
                {Array.from(waiting.entries()).map(([qid, n]) => {
                  const hand = checked.filter((c) => c.cover!.status === 'unwritten' && c.cover!.q === qid && c.cover!.manual).length;
                  return <li key={qid}>{titleOf(qid) || 'A removed question'}: <b>{n}</b>{hand ? <span className="note"> ({hand} linked by hand)</span> : null}</li>;
                })}
              </ul>
              <p className="note">Draft these answers and they will cover their requirements; then check again.</p>
            </details>
          )}
        </>
      )}
    </div>
  );
}
