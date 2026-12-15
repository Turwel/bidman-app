'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  addToDocuments, createRequest, deleteRequest, listRequests, STATUS_LABEL, updateRequest,
  type ClientRequest, type RequestKind,
} from '@/lib/requests';
import { fileLink, fmtSize } from '@/lib/tenderFiles';
import { fmtDate, stripMarkers } from '@/lib/utils';
import { Icon } from '../Icon';
import { useTender } from './useTender';

/** Admin side: ask the client for evidence or an approval, and read their replies. */
export function ClientRequests({ id }: { id: string }) {
  const { t, ws } = useTender(id);
  const [list, setList] = useState<ClientRequest[] | null>(null);
  const [error, setError] = useState('');
  const [kind, setKind] = useState<RequestKind>('evidence');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [due, setDue] = useState('');
  const [qid, setQid] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState('');

  const load = useCallback(() => {
    listRequests(id).then((r) => { setList(r); setError(''); }).catch((e: Error) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  if (!t) return null;
  const client = ws.clientName(t.client_id);
  const questions = (t.questions || []).filter((q) => q.title?.trim());
  const answered = questions.filter((q) => q.answer?.trim());
  const openEvidence = (t.compliance || []).filter((c) => c.status !== 'ok' && c.status !== 'na' && c.evidence?.trim());
  const asked = new Set((list || []).map((r) => r.title.toLowerCase()));

  async function add(extra?: Partial<ClientRequest>) {
    const q = questions.find((x) => x.id === qid);
    const body = extra || (kind === 'approval'
      ? { kind, title: `Approve the answer: ${q?.title || ''}`.slice(0, 300), detail, due: due || null, question_id: q?.id || '', shared_text: stripMarkers(q?.answer) }
      : { kind, title: title.trim(), detail, due: due || null });
    if (body.kind === 'approval' && !body.shared_text?.trim()) return ws.toast('Choose a question that has an answer');
    if (body.kind === 'evidence' && !body.title?.trim()) return ws.toast('Say what you need');
    setBusy(true);
    try {
      await createRequest({ ...(body as Omit<ClientRequest, "tender_id">), tender_id: id });
      setTitle(''); setDetail(''); setDue(''); setQid('');
      ws.toast(`Sent to ${client}'s portal`);
      load();
    } catch (e) {
      ws.toast((e as Error).message);
    }
    setBusy(false);
  }

  async function act(r: ClientRequest, patch: Partial<ClientRequest>, msg?: string) {
    try { await updateRequest(r.id, patch); if (msg) ws.toast(msg); load(); }
    catch (e) { ws.toast((e as Error).message); }
  }

  /** Shares the current answer again after the client asked for changes. */
  function reshare(r: ClientRequest) {
    const q = questions.find((x) => x.id === r.question_id);
    if (!q?.answer?.trim()) return ws.toast('That question has no answer now');
    act(r, { shared_text: stripMarkers(q.answer), status: 'open', response: '', reviewed: true }, 'Updated answer sent for approval');
  }

  async function remove(r: ClientRequest) {
    if (confirmDel !== r.id) return setConfirmDel(r.id);
    setConfirmDel('');
    try { await deleteRequest(r); load(); }
    catch (e) { ws.toast((e as Error).message); }
  }

  async function open(path: string, name: string) {
    try { window.open(await fileLink({ path, name }), '_blank', 'noopener'); }
    catch (e) { ws.toast((e as Error).message); }
  }

  async function toDocs(r: ClientRequest, f: ClientRequest['files'][number]) {
    try {
      const res = await addToDocuments(r, f);
      ws.toast(res === 'added' ? `${f.name} added to the tender documents` : `${f.name} is already in the tender documents`);
    } catch (e) {
      ws.toast((e as Error).message);
    }
  }

  if (!t.client_id) {
    return <div className="card mb warnbox">Link this tender to a client on the Overview tab to ask them for evidence or approvals in their portal.</div>;
  }

  return (
    <div className="card mb">
      <h2 style={{ margin: 0 }}>Requests to {client}</h2>
      <p className="note" style={{ margin: '4px 0 12px' }}>
        Ask for evidence or for approval of an answer. {client} sees these in their portal and can reply, upload files or approve. They are not emailed: tell the client when you add requests.
      </p>
      {error && <div className="warnbox mb">{error}</div>}

      <div className="reqform">
        <div className="seg" role="tablist" aria-label="Request type">
          <button role="tab" aria-selected={kind === 'evidence'} className={kind === 'evidence' ? 'on' : ''} onClick={() => setKind('evidence')}>Evidence or information</button>
          <button role="tab" aria-selected={kind === 'approval'} className={kind === 'approval' ? 'on' : ''} onClick={() => setKind('approval')}>Approve an answer</button>
        </div>
        {kind === 'evidence' ? (
          <div className="f2 mt">
            <div style={{ gridColumn: '1/-1' }}><label htmlFor="rq-title">What do you need?</label><input id="rq-title" value={title} placeholder="Current ISO 9001 certificate" onChange={(e) => setTitle(e.target.value)} /></div>
          </div>
        ) : (
          <div className="mt">
            <label htmlFor="rq-q">Question</label>
            <select id="rq-q" value={qid} onChange={(e) => setQid(e.target.value)}>
              <option value="">Choose a question with an answer</option>
              {answered.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
            </select>
            {!answered.length && <p className="note">No answers yet. Draft answers on the Questions tab first.</p>}
            <p className="note">The client sees the answer as it is now, without source markers. If you change it later, share it again.</p>
          </div>
        )}
        <div className="f2 mt">
          <div><label htmlFor="rq-detail">Note for the client (optional)</label><textarea id="rq-detail" rows={2} value={detail} placeholder={kind === 'evidence' ? 'Must be valid on 20 January 2027. PDF please.' : 'Please check the figures in the second paragraph.'} onChange={(e) => setDetail(e.target.value)} /></div>
          <div><label htmlFor="rq-due">Reply by (optional)</label><input id="rq-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
        </div>
        <button className="btn s mt" onClick={() => add()} disabled={busy}><Icon name="plus" size={14} />{busy ? 'Sending…' : 'Add to the portal'}</button>
      </div>

      {kind === 'evidence' && openEvidence.some((c) => !asked.has(c.req.toLowerCase())) && (
        <div className="mt">
          <span className="note">Quick add from open compliance items:</span>
          <div className="chips" style={{ marginTop: 6 }}>
            {openEvidence.filter((c) => !asked.has(c.req.toLowerCase())).slice(0, 12).map((c) => (
              <button key={c.id} className="chipb" disabled={busy} title={c.evidence}
                onClick={() => add({ kind: 'evidence', title: c.req.slice(0, 300), detail: c.evidence ? `Evidence needed: ${c.evidence}` : '', due: due || null })}>
                <Icon name="plus" size={12} />{c.req.length > 60 ? c.req.slice(0, 60) + '…' : c.req}
              </button>
            ))}
          </div>
        </div>
      )}

      {list && list.length > 0 && (
        <div className="reqlist mt">
          {list.map((r) => {
            const [label, cls] = STATUS_LABEL[r.status];
            const replied = r.status !== 'open' && r.status !== 'closed';
            return (
              <div key={r.id} className={`req ${!r.reviewed ? 'unread' : ''}`}>
                <div className="row">
                  <span className={`pill ${cls}`}>{label}</span>
                  {!r.reviewed && <span className="pill ok">New reply</span>}
                  <b className="grow">{r.title}</b>
                  {r.due && r.status === 'open' && <span className="note">Reply by {fmtDate(r.due)}</span>}
                  <button className="x" aria-label="Delete request" onClick={() => remove(r)}>{confirmDel === r.id ? 'Delete?' : <Icon name="trash" size={16} />}</button>
                </div>
                {r.detail && <p className="note" style={{ margin: '4px 0' }}>{r.detail}</p>}
                {replied && (
                  <div className="reply">
                    <div className="note">Reply on {fmtDate(r.responded_at)}</div>
                    {r.response && <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{r.response}</p>}
                    {(r.files || []).map((f) => (
                      <div key={f.path} className="row" style={{ gap: 8 }}>
                        <Icon name="file" size={15} />
                        <button className="linkbtn" onClick={() => open(f.path, f.name)}>{f.name}</button>
                        <span className="note">{fmtSize(f.size)}</span>
                        <button className="btn g s" onClick={() => toDocs(r, f)}>Add to tender documents</button>
                      </div>
                    ))}
                  </div>
                )}
                <div className="row mt" style={{ gap: 8 }}>
                  {!r.reviewed && <button className="btn s" onClick={() => act(r, { reviewed: true })}><Icon name="check" size={14} />Mark as read</button>}
                  {r.status === 'changes' && r.kind === 'approval' && <button className="btn g s" onClick={() => reshare(r)}>Share the updated answer</button>}
                  {(r.status === 'answered' || r.status === 'changes') && r.kind === 'evidence' && <button className="btn g s" onClick={() => act(r, { status: 'open', reviewed: true }, 'Asked again')}>Ask for more</button>}
                  {r.status !== 'closed' && <button className="btn g s" onClick={() => act(r, { status: 'closed', reviewed: true })}>Close</button>}
                  {r.status === 'closed' && <button className="btn g s" onClick={() => act(r, { status: 'open' })}>Reopen</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
