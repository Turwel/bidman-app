'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Tender } from '@/lib/types';
import { canPreview, deleteFile, FILE_ACCEPT, fileLink, fmtSize, isImage, listFiles, previewLinks, readStored, uploadFiles, type TenderFile } from '@/lib/tenderFiles';
import { postJSON } from '@/lib/aiClient';
import { fmtDate } from '@/lib/utils';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { useTender } from './useTender';
import { mainFiles, SetupTender } from './SetupTender';

type DetailKey = 'title' | 'buyer' | 'value' | 'deadline' | 'deadline_time' | 'clarify_by' | 'portal' | 'procedure' | 'weighting' | 'contract_length';
type Found = { details: Partial<Record<DetailKey, string | number>>; facts: string[]; source: string };
type Row = { key: DetailKey; label: string; value: string | number; source: string; pick: boolean };

const LABELS: [DetailKey, string][] = [
  ['title', 'Tender title'], ['buyer', 'Buyer'], ['value', 'Estimated value (£)'], ['deadline', 'Deadline'],
  ['deadline_time', 'Deadline time'], ['clarify_by', 'Clarification deadline'], ['portal', 'Portal / link'], ['procedure', 'Procedure'],
  ['weighting', 'Quality / price split'], ['contract_length', 'Contract length'],
];

const empty = (v: unknown) => v === null || v === undefined || v === '' || v === 0;
const when = (d?: string | null, time?: string | null) => (d ? fmtDate(d) + (time ? ', ' + time : '') : '');
type DateNote = { text: string; change?: Partial<Tender> };

const shown = (k: DetailKey, v: unknown) => (v === null || v === undefined || v === '' || (k === 'value' && !v) ? '' : k === 'value' ? '£' + Number(v).toLocaleString('en-GB') : String(v));

/** Stored tender documents, with upload, download and AI filling of the tender details. */
export function TenderFiles({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const [files, setFiles] = useState<TenderFile[] | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<'' | 'upload' | 'read' | 'dates'>('');
  const [dateNote, setDateNote] = useState<DateNote | null>(null);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [facts, setFacts] = useState<{ list: string[]; pick: boolean }>({ list: [], pick: true });
  const [confirmDel, setConfirmDel] = useState('');

  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    listFiles(id).then((f) => {
      setFiles(f);
      setError('');
      previewLinks(f.filter((x) => canPreview(x.name))).then(setThumbs);
    }).catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  if (!t) return null;
  const docs = (files || []).filter((f) => !isImage(f.name));
  const photos = (files || []).filter((f) => isImage(f.name));
  const chosen = docs.filter((f) => picked[f.id] !== false);

  async function upload(list: File[]) {
    setBusy('upload');
    const { stored, skipped, same } = await uploadFiles(id, list);
    const added = stored.filter((f) => !(files || []).some((x) => x.id === f.id));
    if (skipped.length) ws.toast('Not uploaded: ' + skipped.join('; '));
    else ws.toast([added.length || !same.length ? `${added.length} file${added.length === 1 ? '' : 's'} saved` : '', same.length ? `Already uploaded, not added again: ${same.join(', ')}` : ''].filter(Boolean).join('. '));
    setBusy('');
    load();
    if (added.some((f) => !isImage(f.name))) await readKeyDates(added);
  }

  /**
   * Straight after an upload, reads the main new documents (the invitation to tender first) for the deadline
   * and the other key details. Empty fields are filled; a date that differs from the one already set is only
   * offered, never changed without a click.
   */
  async function readKeyDates(list: TenderFile[]) {
    // A package's deadline is the contractor's portal end date; its documents are mostly the end client's.
    if (latest.current?.kind === 'package') return;
    const main = mainFiles(list).slice(0, 2);
    if (!main.length) return;
    setBusy('dates');
    const found: Partial<Record<DetailKey, string | number>> = {};
    let from = '';
    for (const f of main) {
      try {
        const r = await postJSON<Found>('/api/ai/extract-details', { tenderId: id, fileId: f.id });
        for (const [k] of LABELS) {
          const v = r.details[k];
          if (k === 'value' && !(Number(v) >= 1000)) continue;
          if (empty(found[k]) && !empty(v)) found[k] = v!;
        }
        if (r.details.deadline && !from) from = f.name;
      } catch { /* the full set-up reports files it cannot read */ }
    }
    setBusy('');
    const now = latest.current;
    if (!now) return;
    const fill: Partial<Tender> = {};
    for (const [k] of LABELS) {
      if (k === 'title') continue;
      const v = found[k];
      if (!empty(v) && empty(now[k as keyof Tender])) (fill as Record<string, unknown>)[k] = k === 'value' ? Number(v) || 0 : v;
    }
    // A new tender starts with a 12:00 default time; when the date comes from the documents, so does the time.
    if (fill.deadline && found.deadline_time) fill.deadline_time = String(found.deadline_time);
    if (Object.keys(fill).length) save(fill, 100);

    const deadline = String(found.deadline || '');
    const time = String(found.deadline_time || '');
    const clar = fill.clarify_by ? ` Clarification questions close ${fmtDate(String(fill.clarify_by))}.` : '';
    if (fill.deadline) {
      setDateNote({ text: `Deadline ${when(deadline, time)} read from ${from}.${clar} Check it against the portal.` });
      ws.toast('Deadline read from the documents');
    } else if (now.deadline && deadline && (deadline !== now.deadline || (time && time !== now.deadline_time))) {
      setDateNote({
        text: `${from} gives the deadline as ${when(deadline, time)}, but the tender shows ${when(now.deadline, now.deadline_time)}. If this is an extension, use the new date.`,
        change: { deadline, ...(time ? { deadline_time: time } : {}) },
      });
    } else if (!now.deadline && !deadline) {
      setDateNote({ text: `No submission deadline found in ${main.map((f) => f.name).join(' or ')}. Upload the invitation to tender, or set the date above.` });
    } else if (Object.keys(fill).length) {
      setDateNote({ text: `Details read from ${main[0].name}.${clar}` });
    }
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
        <UploadButton label="Upload files" accept={FILE_ACCEPT} busyLabel={busy === 'upload' ? 'Uploading…' : 'Reading the files…'} busy={busy === 'upload' || busy === 'dates'} onFiles={upload} />
      </div>
      <p className="note">The tender pack, specification, pricing schedule and clarifications, plus site photos and maps. Private to you, up to 30 MB per file. The deadline and key dates are read as soon as you upload; AI reads PDF, Word, Excel and text files, not photos.</p>
      {error && <p className="err" style={{ fontSize: 13 }}>{error}</p>}
      {busy === 'dates' && <p className="note datenote">Reading the deadline and key dates from the documents…</p>}
      {dateNote && busy !== 'dates' && (
        <div className={`datenote ${dateNote.change ? 'ask' : ''}`}>
          <Icon name={dateNote.change ? 'alert' : 'spark'} size={15} />
          <span>{dateNote.text}</span>
          {dateNote.change && <button className="btn s" onClick={() => { save(dateNote.change!, 100); setDateNote(null); ws.toast('Deadline updated'); }}>Use the new date</button>}
          <button className="linkbtn" onClick={() => setDateNote(null)}>{dateNote.change ? 'Keep' : 'Dismiss'}</button>
        </div>
      )}
      {files && !files.length && !error && <p className="note">No documents yet. Upload the tender pack to start.</p>}
      {photos.length > 0 && (
        <div className="photos mt">
          <h3>Photos and maps <span className="note">({photos.length})</span></h3>
          <ul>
            {photos.map((f) => (
              <li key={f.id}>
                <button className="thumb" title={`Open ${f.name}`} onClick={() => (thumbs[f.id] ? window.open(thumbs[f.id], '_blank', 'noopener') : download(f))}>
                  {thumbs[f.id] ? <img src={thumbs[f.id]} alt={f.name} loading="lazy" /> : <span className="thumb-x"><Icon name="map" size={22} /><span>{f.name.split('.').pop()?.toUpperCase()}</span></span>}
                </button>
                <div className="thumb-row">
                  <span className="fname" title={f.name}>{f.name}</span>
                  <button className="iconbtn" title={confirmDel === f.id ? 'Click again to delete' : 'Delete file'} aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>
                    <Icon name="trash" size={14} className={confirmDel === f.id ? 'risk' : ''} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {docs.length > 0 && (
        <>
          <ul className="files">
            {docs.map((f) => (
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
