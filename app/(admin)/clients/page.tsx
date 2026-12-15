'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useWorkspace } from '@/components/Workspace';
import { STAGE_NAME } from '@/lib/constants';
import { postJSON } from '@/lib/aiClient';
import type { Client } from '@/lib/types';
import { fmtDate, money } from '@/lib/utils';
import { companyIncomplete } from '@/lib/company';
import { ClientProfile, type Profile } from '@/components/ClientProfile';
import { hasProfile } from '@/lib/match';

function ClientForm({ initial, onDone }: { initial?: Client; onDone: () => void }) {
  const { saveClient } = useWorkspace();
  const [name, setName] = useState(initial?.name || '');
  const [contactName, setContactName] = useState(initial?.contact_name || '');
  const [email, setEmail] = useState(initial?.contact_email || '');
  const [profile, setProfile] = useState<Profile>({
    sectors: initial?.sectors || [], keywords: initial?.keywords || '', exclude: initial?.exclude || '',
    regions: initial?.regions || '', min_value: initial?.min_value || 0, max_value: initial?.max_value || 0,
  });
  return (
    <div className="card mb">
      <div className="f2">
        <div><label>Company name</label><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
        <div><label>Contact name</label><input value={contactName} onChange={(e) => setContactName(e.target.value)} /></div>
        <div><label>Contact email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      </div>
      <ClientProfile value={profile} onChange={setProfile} />
      <div className="row mt">
        <button className="btn" disabled={!name.trim()} onClick={async () => { await saveClient({ id: initial?.id, name: name.trim(), contact_name: contactName, contact_email: email, ...profile }); onDone(); }}>Save client</button>
        <button className="btn g" onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

function Invite({ client }: { client: Client }) {
  const { toast } = useWorkspace();
  const [email, setEmail] = useState(client.contact_email || '');
  const [busy, setBusy] = useState(false);
  return (
    <div className="row mt">
      <input type="email" placeholder="client@company.co.uk" value={email} onChange={(e) => setEmail(e.target.value)} style={{ maxWidth: 300 }} />
      <button className="btn g s" disabled={busy || !email} onClick={async () => {
        setBusy(true);
        try { await postJSON('/api/clients/invite', { clientId: client.id, email }); toast('Invite sent to ' + email); }
        catch (e) { toast('Invite failed: ' + (e as Error).message); }
        setBusy(false);
      }}>{busy ? 'Sending…' : 'Invite to portal'}</button>
      <span className="note">They get an email to set a password and will only see {client.name}&apos;s tenders.</span>
    </div>
  );
}

export default function ClientsPage() {
  const { clients, tenders, loaded, deleteClient } = useWorkspace();
  const [editing, setEditing] = useState<Client | 'new' | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!loaded) return <div className="empty">Loading…</div>;
  const list = Object.values(clients).sort((a, b) => a.name.localeCompare(b.name));
  const unassigned = Object.values(tenders).filter((t) => !t.client_id);

  return (
    <>
      <div className="top">
        <div><h1>Clients</h1><div className="sub">Every client, the tenders you run for them and their portal access.</div></div>
        <button className="btn" onClick={() => setEditing('new')}>＋ New client</button>
      </div>
      {companyIncomplete && (
        <div className="card mb warnbox">Before you invite clients, fill in your company details in lib/company.ts. They appear on the <a href="/privacy" target="_blank" rel="noreferrer">privacy notice</a> clients can open from the portal.</div>
      )}
      {editing && <ClientForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />}
      {list.length ? list.map((c) => {
        const items = Object.values(tenders).filter((t) => t.client_id === c.id);
        const won = items.filter((t) => t.stage === 'won').length;
        const lost = items.filter((t) => t.stage === 'lost').length;
        return (
          <div className="card mb" key={c.id}>
            <div className="row">
              <h2 style={{ margin: 0 }}>{c.name}</h2>
              <span className="pill">{items.length} tenders</span><span className="pill ok">{won} won</span><span className="pill">{lost} lost</span>
              <span className="note">{[c.contact_name, c.contact_email].filter(Boolean).join(' · ')}</span>
              {hasProfile(c) ? <Link className="pill ok" href={`/opportunities?client=${c.id}`}>See matching tenders</Link> : <span className="pill w" title="Edit the client to add sectors or keywords">No opportunity profile</span>}
              <button className="btn g s right" onClick={() => setEditing(c)}>Edit</button>
              <button className="btn g s" onClick={() => { if (confirm !== c.id) return setConfirm(c.id); setConfirm(null); deleteClient(c.id); }}>{confirm === c.id ? 'Click again to delete' : 'Delete'}</button>
            </div>
            {items.length > 0 && (
              <div className="scroll">
                <table style={{ marginTop: 10 }}>
                  <thead><tr><th>Tender</th><th>Buyer</th><th>Stage</th><th>Deadline</th><th style={{ textAlign: 'right' }}>Value</th></tr></thead>
                  <tbody>{items.map((t) => (
                    <tr key={t.id}><td><Link href={`/tenders/${t.id}`}>{t.title}</Link></td><td>{t.buyer}</td><td><span className="pill">{STAGE_NAME[t.stage]}</span></td><td>{fmtDate(t.deadline)}</td><td style={{ textAlign: 'right' }}>{money(t.value)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <Invite client={c} />
          </div>
        );
      }) : <div className="card empty">No clients yet. Add a client, then link tenders to them.</div>}
      {unassigned.length > 0 && (
        <div className="card">
          <h2>Tenders without a client</h2>
          <ul>{unassigned.map((t) => <li key={t.id}><Link href={`/tenders/${t.id}`}>{t.title}</Link> <span className="note">{t.buyer}</span></li>)}</ul>
        </div>
      )}
    </>
  );
}
