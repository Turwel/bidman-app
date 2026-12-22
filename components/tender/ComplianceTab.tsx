'use client';
import { useState } from 'react';
import { COMP_TYPES, STANDARD_CHECKLIST } from '@/lib/constants';
import { compliancePct } from '@/lib/metrics';
import { postJSON } from '@/lib/aiClient';
import type { CompStatus, ComplianceItem } from '@/lib/types';
import { downloadFile, rid, slug } from '@/lib/utils';
import { useTender } from './useTender';
import { UploadButton } from '../UploadButton';
import { dedupeSimilar, readKeys, readStored, uploadAndRead, type TenderFile } from '@/lib/tenderFiles';
import { StoredDocs } from './StoredDocs';
import { CoverageCheck, CoverPill } from './CoverageCheck';

type Extracted = { requirement: string; section: string; type: string; evidence: string; src?: string; pick: boolean; same?: string };
type Found = Omit<Extracted, 'pick' | 'same'>;
const CYCLE: CompStatus[] = ['todo', 'ok', 'flag', 'na'];
const blank = (): ComplianceItem => ({ id: rid(), req: '', section: '', type: 'Pass/fail', owner: '', evidence: '', status: 'todo' });

export function ComplianceTab({ id }: { id: string }) {
  const { t, save, setItem, removeItem, ws } = useTender(id);
  const [text, setText] = useState('');
  const [items, setItems] = useState<Extracted[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!t) return null;
  const c = t.compliance || [];
  const done = readKeys(c);
  const pct = compliancePct(c);
  const flags = c.filter((x) => x.status === 'flag').length;
  const todo = c.filter((x) => !x.status || x.status === 'todo').length;

  function addStandard() {
    const have = new Set(c.map((x) => x.req));
    save({ compliance: [...c, ...STANDARD_CHECKLIST.filter((s) => !have.has(s[0])).map(([req, section, type]) => ({ ...blank(), req, section, type }))] }, 200);
  }

  function exportCsv() {
    const rows = [['Status', 'Requirement', 'Section', 'Type', 'Owner', 'Evidence'], ...c.map((x) => [x.status || 'todo', x.req, x.section, x.type, x.owner, x.evidence])];
    const csv = rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    downloadFile(slug(t!.title) + '_compliance.csv', csv, 'text/csv');
  }

  async function extractFiles(files: File[]) {
    setBusy(true);
    try {
      const { results, from, skipped } = await uploadAndRead<Found>('/api/ai/extract-compliance', 'items', id, files, {}, done);
      await showFound(results.map((x, i) => ({ ...x, src: from[i] })), skipped);
    } catch (e) {
      ws.toast('Could not read the files: ' + (e as Error).message);
    }
    setBusy(false);
  }

  async function readDocs(files: TenderFile[]) {
    setBusy(true);
    try {
      const { results, from, skipped } = await readStored<Found>('/api/ai/extract-compliance', 'items', files);
      await showFound(results.map((x, i) => ({ ...x, src: from[i] })), skipped);
    } catch (e) {
      ws.toast('Could not read the files: ' + (e as Error).message);
    }
    setBusy(false);
  }

  /** Lists new requirements for review. Ones already in the matrix are left out, or shown unticked when only the words differ. */
  async function showFound(found: Found[], skipped: string[]) {
    const have = c.map((x) => x.req);
    const { fresh, dupes } = dedupeSimilar(found, (x) => x.requirement, have);
    let covered: Record<number, string> = {};
    let unchecked = false;
    if (fresh.length && have.length) {
      try { covered = (await postJSON<{ covered: Record<number, string> }>('/api/ai/compliance-match', { have, found: fresh.map((x) => x.requirement) })).covered; }
      catch { unchecked = true; }
    }
    setItems(fresh.map((x, i) => ({ ...x, pick: !covered[i], ...(covered[i] ? { same: covered[i] } : {}) })));
    const n = Object.keys(covered).length;
    const notes = [
      unchecked ? 'Could not check for repeats in other words: look through the list before adding' : '',
      n ? `${n} already listed in other words, left unticked` : '',
      dupes ? `${dupes} already in the matrix or repeated, left out` : '',
      skipped.length ? 'Not read: ' + skipped.join('; ') : '',
      !found.length && !skipped.length ? 'No requirements found' : '',
    ].filter(Boolean);
    if (notes.length) ws.toast(notes.join('. '));
  }

  async function extract() {
    setBusy(true);
    try {
      const r = await postJSON<{ items: Found[] }>('/api/ai/extract-compliance', { text });
      await showFound(r.items, []);
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setBusy(false);
  }

  function addPicked() {
    const add = (items || []).filter((x) => x.pick).map((x) => ({ ...blank(), req: x.requirement, section: x.section, type: x.type || 'Pass/fail', evidence: x.evidence, ...(x.src ? { src: x.src } : {}) }));
    save({ compliance: [...c, ...add] }, 200);
    setItems(null);
    setText('');
    ws.toast(`${add.length} requirements added`);
  }

  return (
    <>
      <div className="card mb">
        <div className="row">
          <div style={{ flex: 1 }}>
            <div className="row"><b>{pct}% evidenced</b><span className="pill">{todo} to do</span>{flags > 0 && <span className="pill w">{flags} flagged</span>}</div>
            <div className="bar" style={{ marginTop: 8, height: 12 }}><i style={{ width: `${pct}%` }} /></div>
          </div>
          <button className="btn g s" onClick={addStandard}>Add standard checklist</button>
          <button className="btn g s" onClick={() => save({ compliance: [...c, blank()] }, 200)}>＋ Add requirement</button>
          <button className="btn g s" onClick={exportCsv} disabled={!c.length}>Download CSV</button>
        </div>
      </div>

      <div className="ai mb">
        <h3>Extract requirements with AI</h3>
        <p className="note">Read the tender documents already uploaded, upload new ones, or paste the PSQ, ITT instructions or specification text. AI lists every pass/fail and mandatory item for you to check.</p>
        <StoredDocs id={id} busy={busy} label="Extract from ticked documents" done={done} onRead={readDocs} />
        <div className="row" style={{ marginBottom: 8 }}><UploadButton label="Upload other files" busy={busy} onFiles={extractFiles} /><span className="note">Up to 30 MB each. Files are kept under Overview.</span></div>
        <textarea rows={5} placeholder="Paste tender text here" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn s" onClick={extract} disabled={busy || !text.trim()}>{busy ? 'Reading the tender…' : 'Extract requirements'}</button>
        </div>
        {items && items.length > 0 && (
          <div style={{ marginTop: 10 }}>
            {items.map((r, i) => (
              <label key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 500, color: 'var(--ink)', fontSize: 14, margin: '6px 0' }}>
                <input type="checkbox" checked={r.pick} style={{ width: 20, height: 20, flex: 'none' }} onChange={(e) => setItems(items.map((x, k) => (k === i ? { ...x, pick: e.target.checked } : x)))} />
                <span><b>{r.requirement}</b> <span className="note">{r.section} · {r.type}</span>{r.evidence && <><br /><span className="note">Evidence: {r.evidence}</span></>}{r.same && <><br /><span className="note"><b>Already listed as:</b> {r.same}</span></>}</span>
              </label>
            ))}
            <button className="btn s" onClick={addPicked}>Add selected to matrix</button>
          </div>
        )}
      </div>

      {c.length > 0 && <CoverageCheck id={id} />}

      <div className="card scroll">
        {c.length ? (
          <>
            <table>
              <thead><tr><th style={{ width: 50 }}>Status</th><th>Requirement</th><th style={{ width: 170 }}>In the answers</th><th style={{ width: 130 }}>Section</th><th style={{ width: 130 }}>Type</th><th style={{ width: 120 }}>Owner</th><th>Evidence / note</th><th style={{ width: 40 }} /></tr></thead>
              <tbody>
                {c.map((r, i) => (
                  <tr key={r.id || i}>
                    <td>
                      <button className={`st ${r.status || ''}`} title="Click to change status" aria-label={`Status ${r.status || 'to do'}`}
                        onClick={() => setItem('compliance', i, 'status', CYCLE[(CYCLE.indexOf(r.status || 'todo') + 1) % 4], 400)}>
                        {r.status === 'ok' ? '✓' : r.status === 'flag' ? '!' : r.status === 'na' ? '–' : ''}
                      </button>
                    </td>
                    <td><input value={r.req} onChange={(e) => setItem('compliance', i, 'req', e.target.value)} /></td>
                    <td>{r.status === 'na' ? <span className="note">Not applicable</span> : <CoverPill cover={r.cover} question={(t.questions || []).find((q) => q.id === r.cover?.q)?.title} />}</td>
                    <td><input value={r.section} onChange={(e) => setItem('compliance', i, 'section', e.target.value)} /></td>
                    <td><select value={r.type} onChange={(e) => setItem('compliance', i, 'type', e.target.value, 300)}>{COMP_TYPES.map((o) => <option key={o}>{o}</option>)}</select></td>
                    <td><input value={r.owner} onChange={(e) => setItem('compliance', i, 'owner', e.target.value)} /></td>
                    <td><input value={r.evidence} placeholder="Certificate, expiry, file name…" onChange={(e) => setItem('compliance', i, 'evidence', e.target.value)} /></td>
                    <td><button className="x" aria-label="Remove" onClick={() => removeItem('compliance', i)}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">Status: click to cycle empty (to do) → ✓ evidenced → ! flagged → – not applicable.</p>
          </>
        ) : (
          <div className="empty">No requirements yet. Add the standard checklist or extract them from the tender text.</div>
        )}
      </div>
    </>
  );
}
