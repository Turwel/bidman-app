'use client';
import { useState } from 'react';
import type { SubmitItem } from '@/lib/types';
import { dedupe, listFiles, readStored } from '@/lib/tenderFiles';
import { rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { useTender } from './useTender';

const GROUPS = ['Portal and deadlines', 'Documents to return', 'Signatures and declarations', 'Format and limits', 'Pricing'];

/** A checklist for this tender, read by AI from its stored documents, that you tick off before submitting. */
export function SubmissionChecklist({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const [busy, setBusy] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [adding, setAdding] = useState('');
  if (!t) return null;
  const list = t.submission_list || [];
  const done = list.filter((x) => x.done).length;
  const set = (next: SubmitItem[]) => save({ submission_list: next }, 300);

  /** Reads every stored tender document. Keeps ticks on items that are found again. */
  async function build() {
    if (list.length && !confirm) return setConfirm(true);
    setConfirm(false);
    setBusy('Finding the tender documents…');
    try {
      const files = await listFiles(id);
      if (!files.length) { setBusy(''); return ws.toast('Upload the tender documents on the Overview tab first'); }
      setBusy(`Reading ${files.length} document${files.length === 1 ? '' : 's'}…`);
      const { results, skipped } = await readStored<Omit<SubmitItem, 'id' | 'done'>>('/api/ai/submission-checklist', 'items', files);
      const { fresh } = dedupe(results, (x) => x.item, []);
      const ticked = new Set(list.filter((x) => x.done).map((x) => x.item.toLowerCase()));
      const manual = list.filter((x) => x.source === 'Added by you');
      const next = [...fresh.map((x) => ({ ...x, id: rid(), done: ticked.has(x.item.toLowerCase()) })), ...manual];
      if (fresh.length) set(next);
      ws.toast([fresh.length ? `${fresh.length} checks found` : 'No submission rules found', skipped.length ? 'Not read: ' + skipped.join('; ') : ''].filter(Boolean).join('. '));
    } catch (e) {
      ws.toast((e as Error).message);
    }
    setBusy('');
  }

  function add() {
    if (!adding.trim()) return;
    set([...list, { id: rid(), group: 'Documents to return', item: adding.trim(), detail: '', source: 'Added by you', done: false }]);
    setAdding('');
  }

  return (
    <div className="card mb">
      <div className="row">
        <div>
          <h2 style={{ margin: 0 }}>Submission checklist for this tender</h2>
          <p className="note" style={{ margin: '4px 0 0' }}>Built by AI from the documents on the Overview tab: forms to return, signatures, format rules, portal steps and deadlines. Check each against the pack.</p>
        </div>
        <span className="right" />
        <button className="btn s" onClick={build} disabled={!!busy}><Icon name="spark" size={15} />{busy || (confirm ? 'Click again to rebuild' : list.length ? 'Rebuild from documents' : 'Build from documents')}</button>
      </div>
      {list.length > 0 && (
        <>
          <div className="row mt"><b>{done} of {list.length} done</b><div className="bar" style={{ flex: 1 }}><i style={{ width: `${Math.round((done / list.length) * 100)}%` }} /></div></div>
          {GROUPS.filter((g) => list.some((x) => x.group === g)).map((g) => (
            <div key={g} className="subgroup">
              <h3>{g}</h3>
              <ul>
                {list.map((x, i) => x.group !== g ? null : (
                  <li key={x.id} className={x.done ? 'done' : ''}>
                    <input type="checkbox" checked={x.done} aria-label={x.item} onChange={(e) => set(list.map((y, k) => (k === i ? { ...y, done: e.target.checked } : y)))} />
                    <div>
                      <b>{x.item}</b>
                      {x.detail && <div className="note">{x.detail}</div>}
                      <div className="note src">{x.source}</div>
                    </div>
                    <button className="x" aria-label={`Remove ${x.item}`} onClick={() => set(list.filter((_, k) => k !== i))}>×</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      <div className="row mt">
        <input placeholder="Add your own check, such as Get the director to sign the Form of Tender" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <button className="btn g s" onClick={add}>Add</button>
      </div>
    </div>
  );
}
