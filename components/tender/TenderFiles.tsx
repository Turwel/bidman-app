'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Tender } from '@/lib/types';
import { deleteFile, fileLink, fmtSize, listFiles, readStored, uploadFiles, type TenderFile } from '@/lib/tenderFiles';
import { postJSON } from '@/lib/aiClient';
import { fmtDate } from '@/lib/utils';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { useTender } from './useTender';
import { SetupTender } from './SetupTender';

type DetailKey = 'title' | 'buyer' | 'value' | 'deadline' | 'deadline_time' | 'clarify_by' | 'portal' | 'procedure' | 'weighting' | 'contract_length';
type Found = { details: Partial<Record<DetailKey, string | number>>; facts: string[]; source: string };
type Row = { key: DetailKey; label: string; value: string | number; source: string; pick: boolean };

const LABELS: [DetailKey, string][] = [
  ['title', 'Tender title'], ['buyer', 'Buyer'], ['value', 'Estimated value (£)'], ['deadline', 'Deadline'],
  ['deadline_time', 'Deadline time'], ['clarify_by', 'Clarification deadline'], ['portal', 'Portal / link'], ['procedure', 'Procedure'],
  ['weighting', 'Quality / price split'], ['contract_length', 'Contract length'],
];

const shown = (k: DetailKey, v: unknown) => (v === null || v === undefined || v === '' || (k === 'value' && !v) ? '' : k === 'value' ? '£' + Number(v).toLocaleString('en-GB') : String(v));

/** Stored tender documents, with upload, download and AI filling of the tender details. */
export function TenderFiles({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const [files, setFiles] = useState<TenderFile[] | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<'' | 'upload' | 'read'>('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [facts, setFacts] = useState<{ list: string[]; pick: boolean }>({ list: [], pick: true });
  const [confirmDel, setConfirmDel] = useState('');

  const load = useCallback(() => {
    listFiles(id).then((f) => { setFiles(f); setError(''); }).catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  if (!t) return null;
  const chosen = (files || []).filter((f) => picked[f.id] !== false);

  async function upload(list: File[]) {
    setBusy('upload');
    const { stored, skipped } = await uploadFiles(id, list);
    if (skipped.length) ws.toast('Not uploaded: ' + skipped.join('; '));
    else ws.toast(`${stored.length} file${stored.length === 1 ? '' : 's'} saved`);
    setBusy('');
    load();
  }

  async function download(f: TenderFile) {
    try { window.open(await fileLink(f), '_blank', 'noopener'); }
    catch (e) { ws.toast((e as Error).message); }
  }

  async function remove(f: TenderFile) {
    if (confirmDel !== f.id) return setConfirmDel(f.id);
    setConfirmDel('');
    try { await deleteFile(f); load(); }
    catch (e) { ws.toast((e as Error).message); }
  }

  /** Reads each chosen file and keeps the first value found for each detail. */
  async function fillDetails() {
    if (!chosen.length) return ws.toast('Choose at least one file');
    setBusy('read');
    const found: Partial<Record<DetailKey, { value: string | number; source: string }>> = {};
    const allFacts: string[] = [];
    const skipped: string[] = [];
    for (const f of chosen) {
      try {
        const r = await postJSON<Found>('/api/ai/extract-details', { tenderId: id, fileId: f.id });
        for (const [k] of LABELS) {
          const v = r.details[k];
          if (!found[k] && v !== undefined && v !== '' && v !== 0) found[k] = { value: v, source: f.name };
        }
        for (const x of r.facts) if (!allFacts.includes(x)) allFacts.push(x);
      } catch (e) {
        skipped.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    const next = LABELS.filter(([k]) => found[k]).map(([k, label]) => {
      const cur = t![k as keyof Tender];
      return { key: k, label, value: found[k]!.value, source: found[k]!.source, pick: !shown(k, cur) };
    });
    setRows(next);
    setFacts({ list: allFacts, pick: allFacts.length > 0 });
    if (skipped.length) ws.toast('Not read: ' + skipped.join('; '));
    else if (!next.length && !allFacts.length) ws.toast('No tender details found in those files');
    setBusy('');
  }

  function apply() {
    const patch: Partial<Tender> = {};
    for (const r of rows || []) if (r.pick) (patch as Record<string, unknown>)[r.key] = r.key === 'value' ? Number(r.value) || 0 : r.value;
    if (facts.pick && facts.list.length) {
      const add = facts.list.map((x) => '- ' + x).join('\n');
      patch.notes = [t!.notes?.trim(), 'Key facts from the tender documents:\n' + add].filter(Boolean).join('\n\n');
    }
    if (!Object.keys(patch).length) return ws.toast('Nothing selected');
    save(patch, 100);
    setRows(null);
    setFacts({ list: [], pick: true });
    ws.toast('Tender details updated');
  }

  return (
    <div className="card mb">
      <div className="row">
        <h2 style={{ margin: 0 }}>Tender documents</h2>
        <span className="right" />
        <UploadButton label="Upload documents" busy={busy === 'upload'} onFiles={upload} />
      </div>
      <p className="note">The tender pack, specification, pricing schedule and clarifications. Private to you, up to 30 MB per file. AI reads PDF, Word, Excel and text files.</p>
      {error && <p className="err" style={{ fontSize: 13 }}>{error}</p>}
      {files && !files.length && !error && <p className="note">No documents yet. Upload the tender pack to start.</p>}
      {files && files.length > 0 && (
        <>
          <ul className="files">
            {files.map((f) => (
              <li key={f.id}>
                <input type="checkbox" aria-label={`Use ${f.name} for AI`} checked={picked[f.id] !== false} onChange={(e) => setPicked({ ...picked, [f.id]: e.target.checked })} />
                <Icon name="file" size={16} />
                <button className="linkbtn fname" title="Download" onClick={() => download(f)}>{f.name}</button>
                <span className="note">{fmtSize(f.size)} · {fmtDate(f.created_at)}</span>
                <button className="iconbtn" title={confirmDel === f.id ? 'Click again to delete' : 'Delete file'} aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>
                  <Icon name="trash" size={15} className={confirmDel === f.id ? 'risk' : ''} />
                </button>
              </li>
            ))}
          </ul>
          <div className="row mt">
            <button className="btn s" onClick={fillDetails} disabled={!!busy || !chosen.length}>
              <Icon name="spark" size={15} />{busy === 'read' ? `Reading ${chosen.length} file${chosen.length === 1 ? '' : 's'}…` : 'Fill details from documents'}
            </button>
            <span className="note">Uses the ticked files. You choose what to keep before anything changes.</span>
          </div>
          <SetupTender id={id} files={chosen} />
        </>
      )}
      {rows && (rows.length > 0 || facts.list.length > 0) && (
        <div className="found mt">
          <h3>Found in the documents</h3>
          <table>
            <thead><tr><th /><th>Field</th><th>Now</th><th>Found</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td><input type="checkbox" aria-label={`Use ${r.label}`} checked={r.pick} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, pick: e.target.checked } : x)))} /></td>
                  <td>{r.label}</td>
                  <td className="note">{shown(r.key, t[r.key as keyof Tender]) || 'empty'}</td>
                  <td><b>{shown(r.key, r.value)}</b><div className="note">{r.source}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {facts.list.length > 0 && (
            <label className="row mt" style={{ alignItems: 'flex-start', fontWeight: 400 }}>
              <input type="checkbox" checked={facts.pick} onChange={(e) => setFacts({ ...facts, pick: e.target.checked })} style={{ width: 18, height: 18, flex: 'none' }} />
              <span>Add {facts.list.length} key facts to the notes
                <ul className="facts">{facts.list.map((x) => <li key={x}>{x}</li>)}</ul>
              </span>
            </label>
          )}
          <div className="row mt">
            <button className="btn s" onClick={apply}>Apply selected</button>
            <button className="btn g s" onClick={() => setRows(null)}>Discard</button>
          </div>
        </div>
      )}
    </div>
  );
}
