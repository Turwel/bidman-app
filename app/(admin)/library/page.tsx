'use client';
import { useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { LibraryImport } from '@/components/LibraryImport';
import { LIBRARY_TYPES } from '@/lib/constants';
import type { LibraryItem, LibraryType } from '@/lib/types';
import { needsAttention, upkeep } from '@/lib/upkeep';
import { fmtDate, words } from '@/lib/utils';

type Draft = { id?: string; title: string; type: LibraryType; tags: string; body: string; expires_on: string | null };

export default function LibraryPage() {
  const { library, loaded, saveLibrary, deleteLibrary, toast } = useWorkspace();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [confirm, setConfirm] = useState(false);
  if (!loaded) return <div className="empty">Loading…</div>;

  const all = Object.values(library);
  const attention = needsAttention(all);
  const items = (type === 'attention' ? attention : all)
    .filter((x) => (!type || type === 'attention' || x.type === type) && (!q || `${x.title} ${x.tags} ${x.body}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

  const open = (x?: LibraryItem) => { setConfirm(false); setEdit(x ? { id: x.id, title: x.title, type: x.type, tags: x.tags, body: x.body, expires_on: x.expires_on || null } : { title: '', type: 'answer', tags: '', body: '', expires_on: null }); };

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy blocked: select the text and copy manually'); }
  }

  return (
    <>
      <div className="top">
        <div><h1>Bid library</h1><div className="sub">Reusable answers, case studies and policies. Pick them as evidence when drafting.</div></div>
        <button className="btn" onClick={() => open()}>＋ New item</button>
      </div>
      <LibraryImport />
      {edit && (
        <div className="card mb">
          <div className="f2">
            <div><label>Title</label><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} autoFocus /></div>
            <div><label>Type</label><select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value as LibraryType })}>{LIBRARY_TYPES.map((o) => <option key={o}>{o}</option>)}</select></div>
            <div><label>Tags (comma separated)</label><input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} /></div>
            <div><label>Expiry or renewal date</label><input type="date" value={edit.expires_on || ''} onChange={(e) => setEdit({ ...edit, expires_on: e.target.value || null })} /><div className="note">For certificates, insurance and registrations. AI drafts will not present expired items as current.</div></div>
          </div>
          <div className="mt"><label>Text</label><textarea rows={9} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} /></div>
          <div className="row mt">
            <button className="btn" onClick={async () => { await saveLibrary({ ...edit, title: edit.title || 'Untitled' }); setEdit(null); }}>Save item</button>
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
        </select>
        {attention.length > 0 && type !== 'attention' && (
          <button className="linkbtn" onClick={() => setType('attention')}>{attention.length} item{attention.length === 1 ? '' : 's'} expired, expiring or due for review</button>
        )}
      </div>
      {items.length ? (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
          {items.map((x) => (
            <div className="card" key={x.id}>
              <div className="row"><span className="pill ok">{x.type}</span>{upkeep(x).level && <span className={`pill ${upkeep(x).level}`}>{upkeep(x).label}</span>}<span className="note right">{words(x.body)} words</span></div>
              <h2 style={{ margin: '10px 0 6px' }}>{x.title}</h2>
              <div className="note">{x.tags}</div>
              {x.source && <div className="note">From {x.source}</div>}
              {x.expires_on && <div className="note">Expires {fmtDate(x.expires_on)}</div>}
              <p style={{ margin: '8px 0', color: 'var(--mut)' }}>{String(x.body || '').slice(0, 220)}{(x.body || '').length > 220 ? '…' : ''}</p>
              <div className="row">
                <button className="btn g s" onClick={() => open(x)}>Edit</button>
                <button className="btn g s" onClick={() => copy(x.body)}>Copy text</button>
                {upkeep(x).label === 'Review due' && <button className="btn g s" title="Confirm the text is still true" onClick={async () => { await saveLibrary({ id: x.id }); toast('Marked as checked'); }}>Still true</button>}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="card empty">Nothing here yet. Upload your company documents above, or save strong answers and case studies to reuse them.</div>}
    </>
  );
}
