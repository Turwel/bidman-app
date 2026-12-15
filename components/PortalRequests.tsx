'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fileLink, fmtSize, MAX_MB } from '@/lib/tenderFiles';
import { respond, STATUS_LABEL, type ClientRequest } from '@/lib/requests';
import { daysTo, fmtDate } from '@/lib/utils';
import { Icon } from './Icon';

const CLIENT_LABEL: Record<ClientRequest['status'], string> = {
  open: 'Waiting for you',
  answered: 'Sent',
  approved: 'Approved',
  changes: 'Changes requested',
  closed: 'Closed',
};

/** One request in the client portal: send evidence, or approve an answer or ask for changes. */
function Item({ r }: { r: ClientRequest }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const d = daysTo(r.due);
  const cls = r.status === 'open' ? 'w' : STATUS_LABEL[r.status][1];

  async function send(decision: 'answered' | 'approved' | 'changes') {
    setError('');
    if (decision === 'changes' && !text.trim()) return setError('Say what should change.');
    if (decision === 'answered' && !text.trim() && !files.length) return setError('Add a file or a note.');
    setBusy(true);
    try {
      await respond(r, decision, text.trim(), files);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function open(path: string, name: string) {
    try { window.open(await fileLink({ path, name }), '_blank', 'noopener'); }
    catch (e) { setError((e as Error).message); }
  }

  return (
    <div className="req">
      <div className="row">
        <span className={`pill ${cls}`}>{CLIENT_LABEL[r.status]}</span>
        <b className="grow">{r.title}</b>
        {r.due && r.status === 'open' && <span className={`note ${d != null && d <= 2 ? 'warn' : ''}`}>Please reply by {fmtDate(r.due)}</span>}
      </div>
      {r.detail && <p className="note" style={{ margin: '4px 0' }}>{r.detail}</p>}
      {r.kind === 'approval' && r.shared_text && <div className="shared">{r.shared_text}</div>}

      {r.status === 'open' ? (
        <>
          {r.kind === 'evidence' ? (
            <>
              <label htmlFor={`t${r.id}`} className="sr">Note for BIDMAN</label>
              <textarea id={`t${r.id}`} rows={2} placeholder="Add a note (optional if you attach files)" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
              <div className="row mt" style={{ gap: 8 }}>
                <button type="button" className="btn g s" onClick={() => pick.current?.click()} disabled={busy}><Icon name="upload" size={14} />Attach files</button>
                <input ref={pick} type="file" multiple hidden onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ''; setFiles((x) => [...x, ...f].slice(0, 20)); }} />
                {files.map((f, i) => (
                  <span key={i} className="pill">{f.name} · {fmtSize(f.size)} <button type="button" className="linkbtn" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((_, k) => k !== i))}>×</button></span>
                ))}
                <span className="right" />
                <button type="button" className="btn s" onClick={() => send('answered')} disabled={busy}>{busy ? 'Sending…' : 'Send to BIDMAN'}</button>
              </div>
              <p className="note">Up to {MAX_MB} MB per file. Only BIDMAN can see what you send.</p>
            </>
          ) : asking ? (
            <>
              <label htmlFor={`t${r.id}`}>What should change?</label>
              <textarea id={`t${r.id}`} rows={3} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} autoFocus />
              <div className="row mt" style={{ gap: 8 }}>
                <button type="button" className="btn s" onClick={() => send('changes')} disabled={busy}>{busy ? 'Sending…' : 'Send changes'}</button>
                <button type="button" className="btn g s" onClick={() => { setAsking(false); setText(''); }} disabled={busy}>Cancel</button>
              </div>
            </>
          ) : (
            <div className="row mt" style={{ gap: 8 }}>
              <button type="button" className="btn s" onClick={() => send('approved')} disabled={busy}><Icon name="check" size={14} />{busy ? 'Sending…' : 'Approve'}</button>
              <button type="button" className="btn g s" onClick={() => setAsking(true)} disabled={busy}>Ask for changes</button>
            </div>
          )}
          {error && <p className="note risk" role="alert">{error}</p>}
        </>
      ) : (
        (r.response || (r.files || []).length > 0) && (
          <div className="reply">
            <div className="note">You replied on {fmtDate(r.responded_at)}</div>
            {r.response && <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{r.response}</p>}
            {(r.files || []).map((f) => (
              <div key={f.path}><button type="button" className="linkbtn" onClick={() => open(f.path, f.name)}>{f.name}</button> <span className="note">{fmtSize(f.size)}</span></div>
            ))}
          </div>
        )
      )}
    </div>
  );
}

/** Requests from BIDMAN on one tender, open ones first. */
export function PortalRequests({ items }: { items: ClientRequest[] }) {
  if (!items.length) return null;
  const sorted = [...items].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'));
  const open = items.filter((r) => r.status === 'open').length;
  return (
    <section className="card portal-reqs">
      <h2 style={{ margin: 0 }}>Requests from BIDMAN</h2>
      <p className="note" style={{ margin: '4px 0 12px' }}>
        {open ? `${open} ${open === 1 ? 'item needs' : 'items need'} your input.` : 'Nothing waiting for you. Thank you.'}
      </p>
      <div className="reqlist">{sorted.map((r) => <Item key={r.id} r={r} />)}</div>
    </section>
  );
}
