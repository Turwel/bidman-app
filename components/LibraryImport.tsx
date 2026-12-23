'use client';
import { useCallback, useEffect, useState } from 'react';
import { useWorkspace } from './Workspace';
import { postJSON } from '@/lib/aiClient';
import { DepartmentPicker } from './Departments';
import { departmentNames } from '@/lib/departments';
import { LIBRARY_TYPES } from '@/lib/constants';
import type { LibraryType } from '@/lib/types';
import { deleteLibraryFile, fileLink, fmtSize, listLibraryFiles, similar, uploadLibraryFiles, type LibraryFile } from '@/lib/tenderFiles';
import { statusOf } from '@/lib/upkeep';
import { fmtDate, words } from '@/lib/utils';
import { Icon } from './Icon';
import { UploadButton } from './UploadButton';

/** `issues` are what the AI check found to look at before reuse; `dupe` names the item it repeats. */
type Proposed = { title: string; type: LibraryType; tags: string; departments?: string[]; body: string; expires_on: string | null; issues: string[]; source: string; pick: boolean; dupe: string; open: boolean };

/** Upload company documents, let AI split them into library items, then review and add the ones you want. */
export function LibraryImport() {
  const { library, saveLibrary, toast } = useWorkspace();
  const [files, setFiles] = useState<LibraryFile[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [items, setItems] = useState<Proposed[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState('');

  const load = useCallback(() => {
    listLibraryFiles().then((f) => { setFiles(f); setError(''); }).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  /** Asks the AI to split each file in turn, so one slow file does not hold up the others. */
  async function split(list: LibraryFile[]) {
    // Archived items do not count: a new version of one is welcome.
    const current = Object.values(library).filter((x) => statusOf(x) !== 'archived').map((x) => x.title);
    const skipped: string[] = [];
    let found = 0;
    for (const f of list) {
      setBusy(`Splitting ${f.name}…`);
      try {
        const r = await postJSON<{ items: Omit<Proposed, 'pick' | 'dupe' | 'open' | 'source'>[] }>('/api/ai/split-library', { libraryFileId: f.id });
        r.items.forEach((x) => { x.issues = x.issues || []; });
        found += r.items.length;
        setItems((prev) => {
          const seen = [...current, ...prev.map((x) => x.title)];
          const add = r.items.map((x) => {
            const dupe = seen.find((s) => similar(s, x.title)) || '';
            seen.push(x.title);
            return { ...x, source: f.name, pick: !dupe, dupe, open: false };
          });
          return [...prev, ...add];
        });
      } catch (e) {
        skipped.push(`${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy('');
    if (skipped.length) toast('Not read: ' + skipped.join('; '));
    else if (!found) toast('No reusable content found');
  }

  async function upload(list: File[]) {
    setBusy('Uploading…');
    const { stored, skipped } = await uploadLibraryFiles(list);
    if (skipped.length) toast('Not uploaded: ' + skipped.join('; '));
    load();
    if (stored.length) await split(stored);
    else setBusy('');
  }

  async function addPicked() {
    const chosen = items.filter((x) => x.pick);
    if (!chosen.length) return toast('Nothing selected');
    setSaving(true);
    let drafts = 0;
    for (const x of chosen) {
      // Anything the check flagged, or that repeats an item, goes in as a draft with the reasons attached.
      const notes = [...x.issues, ...(x.dupe ? [`Similar to "${x.dupe}" already in the library: keep the better one and archive the other.`] : [])];
      if (notes.length) drafts++;
      await saveLibrary({ title: x.title || 'Untitled', type: x.type, tags: x.tags, departments: x.departments || [], body: x.body, source: x.source, ...(x.expires_on ? { expires_on: x.expires_on } : {}), status: notes.length ? 'draft' : 'approved', review_note: notes.join(' ') });
    }
    setItems(items.filter((x) => !x.pick));
    setSaving(false);
    toast(`${chosen.length} item${chosen.length === 1 ? '' : 's'} added to the library${drafts ? `, ${drafts} as draft${drafts === 1 ? '' : 's'} to check` : ''}`);
  }

  async function remove(f: LibraryFile) {
    if (confirmDel !== f.id) return setConfirmDel(f.id);
    setConfirmDel('');
    try { await deleteLibraryFile(f); load(); } catch (e) { toast((e as Error).message); }
  }

  const upd = (i: number, patch: Partial<Proposed>) => setItems(items.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const picked = items.filter((x) => x.pick).length;

  return (
    <div className="card mb import">
      <div className="row">
        <div>
          <h2 style={{ margin: 0 }}>Import from documents</h2>
          <p className="note" style={{ margin: '4px 0 0' }}>Upload a company profile, policies, past bids, CVs or certificates. AI splits each one into library items and flags anything written for one buyer, unsupported claims and dated content. Flagged items are added as drafts to check. Up to 30 MB per file.</p>
        </div>
        <span className="right" />
        <UploadButton label="Upload documents" busy={!!busy} onFiles={upload} />
      </div>
      {busy && <p className="note busy"><Icon name="spark" size={14} />{busy} Long documents can take a minute or two.</p>}
      {error && <p className="err" style={{ fontSize: 13 }}>{error}</p>}

      {items.length > 0 && (
        <div className="proposed mt">
          <div className="row">
            <h3 style={{ margin: 0 }}>{items.length} suggested items</h3>
            <button className="linkbtn" onClick={() => setItems(items.map((x) => ({ ...x, pick: true })))}>Select all</button>
            <button className="linkbtn" onClick={() => setItems(items.map((x) => ({ ...x, pick: false })))}>Select none</button>
            <span className="right" />
            <button className="btn g s" onClick={() => setItems([])}>Discard all</button>
            <button className="btn s" onClick={addPicked} disabled={saving || !picked}>{saving ? 'Adding…' : `Add ${picked} to library`}</button>
          </div>
          <ul>
            {items.map((x, i) => (
              <li key={i} className={x.pick ? 'on' : ''}>
                <div className="row">
                  <input type="checkbox" aria-label={`Add ${x.title}`} checked={x.pick} onChange={(e) => upd(i, { pick: e.target.checked })} />
                  <input className="ptitle" value={x.title} onChange={(e) => upd(i, { title: e.target.value })} aria-label="Title" />
                  <select value={x.type} onChange={(e) => upd(i, { type: e.target.value as LibraryType })} aria-label="Type">
                    {LIBRARY_TYPES.map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div className="row pmeta">
                  {x.dupe && <span className="pill w" title={x.dupe}>Similar to an item already in the library</span>}
                  {x.issues.length > 0 && <span className="pill w">{x.issues.length} to check</span>}
                  <span className="note">{words(x.body)} words · {departmentNames(x.departments) || 'Whole company'} · from {x.source}{x.expires_on ? ` · expires ${fmtDate(x.expires_on)}` : ''}</span>
                  <button className="linkbtn right" onClick={() => upd(i, { open: !x.open })}>{x.open ? 'Hide text' : 'Check and edit text'}</button>
                </div>
                {x.issues.length > 0 && <div className="reviewnote"><strong>Check before reuse:</strong> {x.issues.join(' ')} <span className="note">Added as a draft until you approve it.</span></div>}
                {x.open ? (
                  <>
                    <div className="f2">
                      <label>Tags<input value={x.tags} onChange={(e) => upd(i, { tags: e.target.value })} /></label>
                      <label>Expiry date (certificates and insurance)<input type="date" value={x.expires_on || ''} onChange={(e) => upd(i, { expires_on: e.target.value || null })} /></label>
                    </div>
                    <div className="mb"><label>Department (none for the whole company)</label><DepartmentPicker value={x.departments} onChange={(v) => upd(i, { departments: v })} /></div>
                    <textarea rows={8} value={x.body} onChange={(e) => upd(i, { body: e.target.value })} aria-label="Text" />
                  </>
                ) : (
                  <p className="pprev">{x.body.slice(0, 200)}{x.body.length > 200 ? '…' : ''}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {files && files.length > 0 && (
        <details className="mt">
          <summary className="note" style={{ cursor: 'pointer' }}>Source documents ({files.length})</summary>
          <ul className="files">
            {files.map((f) => (
              <li key={f.id}>
                <Icon name="file" size={16} />
                <button className="linkbtn fname" title="Download" onClick={async () => { try { window.open(await fileLink(f), '_blank', 'noopener'); } catch (e) { toast((e as Error).message); } }}>{f.name}</button>
                <span className="note">{fmtSize(f.size)} · {fmtDate(f.created_at)}</span>
                <button className="btn g s" onClick={() => split([f])} disabled={!!busy}>Split again</button>
                <button className="iconbtn" title={confirmDel === f.id ? 'Click again to delete' : 'Delete file'} aria-label={`Delete ${f.name}`} onClick={() => remove(f)}>
                  <Icon name="trash" size={15} className={confirmDel === f.id ? 'risk' : ''} />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
