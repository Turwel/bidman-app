'use client';
import { useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { LibraryImport } from '@/components/LibraryImport';
import { DepartmentPicker } from '@/components/Departments';
import { departmentLabel, departmentNames, DEPARTMENTS } from '@/lib/departments';
import { LIBRARY_TYPES } from '@/lib/constants';
import type { LibraryItem, LibraryStatus, LibraryType } from '@/lib/types';
import { needsAttention, statusOf, upkeep } from '@/lib/upkeep';
import { fmtDate, words } from '@/lib/utils';

type Draft = { id?: string; title: string; type: LibraryType; tags: string; departments: string[]; body: string; expires_on: string | null; status: LibraryStatus; review_note: string };

const STATUS_LABEL: Record<LibraryStatus, string> = { draft: 'Draft to check', approved: 'Approved', archived: 'Archived' };

export default function LibraryPage() {
  const { library, loaded, saveLibrary, deleteLibrary, toast } = useWorkspace();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [dept, setDept] = useState('');
  const [confirm, setConfirm] = useState(false);
  if (!loaded) return <div className="empty">Loading…</div>;

  const all = Object.values(library);
  const attention = needsAttention(all);
  const drafts = all.filter((x) => statusOf(x) === 'draft');
  const archived = all.filter((x) => statusOf(x) === 'archived');
  // Archived items only show when asked for, so the library reads as what is current.
  const base = type === 'attention' ? attention : type === 'draft' ? drafts : type === 'archived' ? archived : all.filter((x) => statusOf(x) !== 'archived');
  const items = base
    .filter((x) => !dept || (dept === 'all' ? !x.departments?.length : x.departments?.includes(dept)))
    .filter((x) => (!type || ['attention', 'draft', 'archived'].includes(type) || x.type === type) && (!q || `${x.title} ${x.tags} ${x.body}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

  const open = (x?: LibraryItem) => { setConfirm(false); setEdit(x ? { id: x.id, title: x.title, type: x.type, tags: x.tags, departments: x.departments || [], body: x.body, expires_on: x.expires_on || null, status: statusOf(x), review_note: x.review_note || '' } : { title: '', type: 'answer', tags: '', departments: [], body: '', expires_on: null, status: 'approved', review_note: '' }); };

  /** Approving clears the review note: the item has been checked. */
  async function setStatus(x: LibraryItem, status: LibraryStatus) {
    await saveLibrary({ id: x.id, status, ...(status === 'approved' ? { review_note: '' } : {}) });
    toast(status === 'approved' ? 'Approved: AI can now use it as evidence' : status === 'archived' ? 'Archived: no longer offered as evidence' : 'Moved back to drafts');
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy blocked: select the text and copy manually'); }
  }

  return (
    <>
      <div className="top">
        <div><h1>Bid library</h1><div className="sub">Reusable answers, case studies and policies. Approved items are offered as evidence when drafting.</div></div>
        <button className="btn" onClick={() => open()}>＋ New item</button>
      </div>
      <LibraryImport />
      {edit && (
        <div className="card mb">
          <div className="f2">
            <div><label>Title</label><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} autoFocus /></div>
            <div><label>Type</label><select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as LibraryType })}>{LIBRARY_TYPES.map((o) => <option key={o}>{o}</option>)}</select></div>
            <div><label>Tags (comma separated)</label><input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} /></div>
            <div><label>Status</label><select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as LibraryStatus })}>{(['draft', 'approved', 'archived'] as LibraryStatus[]).map((o) => <option key={o} value={o}>{STATUS_LABEL[o]}</option>)}</select><div className="note">Only approved items are offered as evidence and used in AI drafts.</div></div>
            <div><label>Expiry or renewal date</label><input type="date" value={edit.expires_on || ''} onChange={(e) => setEdit({ ...edit, expires_on: e.target.value || null })} /><div className="note">For certificates, insurance and registrations. AI drafts will not present expired items as current.</div></div>
            <div style={{ gridColumn: '1/-1' }}><label>Department</label><DepartmentPicker value={edit.departments} onChange={(v) => setEdit({ ...edit, departments: v })} /><div className="note">Choose none for something true of the whole company, such as insurance. AI uses a department&apos;s items only in that department&apos;s tenders.</div></div>
          </div>
          {edit.review_note && <div className="reviewnote mt"><strong>To check before approving:</strong> {edit.review_note}</div>}
          <div className="mt"><label>Text</label><textarea rows={9} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></div>
          <div className="row mt">
            <button className="btn" onClick={async () => { await saveLibrary({ ...edit, title: edit.title || 'Untitled', ...(edit.status === 'approved' ? { review_note: '' } : {}) }); setEdit(null); }}>Save item</button>
            <button className="btn g" onClick={() => setEdit(null)}>Cancel</button>
            {edit.id && <button className="btn r right" onClick={async () => { if (!confirm) return setConfirm(true); await deleteLibrary(edit.id!); setEdit(null); }}>{confirm ? 'Click again to delete' : 'Delete'}</button>}
          </div>
        </div>
      )}
      <div className="row mb" style={{ marginBottom: 12 }}>
        <input placeholder="Search the library" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360 }} />
        <select value={type} onChange={(e) => setType(e.target.value)} style={{ maxWidth: 200 }}>
          <option value="">All types</option>{LIBRARY_TYPES.map((o) => <option key={o}>{o}</option>)}
          <option value="attention">Needs attention ({attention.length})</option>
          <option value="draft">Drafts to check ({drafts.length})</option>
          <option value="archived">Archived ({archived.length})</option>
        </select>
        <select value={dept} onChange={(e) => setDept(e.target.value)} style={{ maxWidth: 240 }} aria-label="Department">
          <option value="">All departments</option>
          {DEPARTMENTS.map((d) => <option key={d.id} value={d.id}>{departmentLabel(d.id)}</option>)}
          <option value="all">Whole company</option>
        </select>
        {drafts.length > 0 && type !== 'draft' && (
          <button className="linkbtn" onClick={() => setType('draft')}>{drafts.length} draft{drafts.length === 1 ? '' : 's'} to check</button>
        )}
        {attention.length > 0 && type !== 'attention' && (
          <button className="linkbtn" onClick={() => setType('attention')}>{attention.length} item{attention.length === 1 ? '' : 's'} expired, expiring or due for review</button>
        )}
      </div>
      {items.length ? (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
          {items.map((x) => (
            <div className="card" key={x.id}>
              <div className="row"><span className="pill ok">{x.type}</span>{statusOf(x) !== 'approved' && <span className={`pill ${statusOf(x) === 'draft' ? 'w' : ''}`}>{STATUS_LABEL[statusOf(x)]}</span>}{upkeep(x).level && <span className={`pill ${upkeep(x).level}`}>{upkeep(x).label}</span>}<span className="note right">{words(x.body)} words</span></div>
              <h2 style={{ margin: '10px 0 6px' }}>{x.title}</h2>
              <div className="note"><b>{departmentNames(x.departments) || 'Whole company'}</b></div>
              <div className="note">{x.tags}</div>
              {x.source && <div className="note">From {x.source}</div>}
              {x.expires_on && <div className="note">Expires {fmtDate(x.expires_on)}</div>}
              {statusOf(x) === 'draft' && x.review_note && <div className="reviewnote">{x.review_note}</div>}
              <p style={{ margin: '8px 0', color: 'var(--mut)' }}>{String(x.body || '').slice(0, 220)}{(x.body || '').length > 220 ? '…' : ''}</p>
              <div className="row">
                <button className="btn g s" onClick={() => open(x)}>Edit</button>
                <button className="btn g s" onClick={() => copy(x.body)}>Copy text</button>
                {statusOf(x) === 'draft' && <button className="btn s" title="Checked and ready to reuse" onClick={() => setStatus(x, 'approved')}>Approve</button>}
                {statusOf(x) === 'archived'
                  ? <button className="btn g s" onClick={() => setStatus(x, 'draft')}>Restore</button>
                  : <button className="btn g s" title="Keep for reference but stop offering it as evidence" onClick={() => setStatus(x, 'archived')}>Archive</button>}
                {upkeep(x).label === 'Review due' && <button className="btn g s" title="Confirm the text is still true" onClick={async () => { await saveLibrary({ id: x.id }); toast('Marked as checked'); }}>Still true</button>}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="card empty">Nothing here yet. Upload your company documents above, or save strong answers and case studies to reuse them.</div>}
    </>
  );
}
