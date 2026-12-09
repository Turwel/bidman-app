'use client';
import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspace } from './Workspace';

export function NewTenderDialog({ onClose }: { onClose: () => void }) {
  const { clients, createTender } = useWorkspace();
  const router = useRouter();
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const id = await createTender({
      title: f.title || 'Untitled tender',
      buyer: f.buyer,
      client_id: f.client_id || null,
      deadline: f.deadline || null,
      deadline_time: f.deadline_time || '12:00',
      value: Number(f.value) || 0,
      portal: f.portal,
      procedure: f.procedure,
      weighting: f.weighting,
      notes: f.notes,
    });
    onClose();
    if (id) router.push(`/tenders/${id}`);
  }

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card" onSubmit={submit} style={{ color: 'var(--ink)' }}>
        <h2>New tender</h2>
        <div className="f2">
          <div style={{ gridColumn: '1/-1' }}><label>Tender title</label><input ref={first} name="title" required /></div>
          <div><label>Buyer</label><input name="buyer" /></div>
          <div>
            <label>Client (who you bid for)</label>
            <select name="client_id" defaultValue="">
              <option value="">No client</option>
              {Object.values(clients).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div><label>Deadline</label><input type="date" name="deadline" /></div>
          <div><label>Time</label><input type="time" name="deadline_time" defaultValue="12:00" /></div>
          <div><label>Estimated value (£)</label><input type="number" name="value" /></div>
          <div><label>Portal / link</label><input name="portal" /></div>
          <div><label>Procedure</label><input name="procedure" placeholder="Open, competitive flexible…" /></div>
          <div><label>Quality / price</label><input name="weighting" placeholder="60/40" /></div>
        </div>
        <div className="mt"><label>Notes</label><textarea name="notes" rows={3} /></div>
        <div className="row mt">
          <button className="btn" type="submit">Create tender</button>
          <button className="btn g" type="button" onClick={onClose}>Cancel</button>
        </div>
        {!Object.keys(clients).length && <p className="note">Tip: add clients on the Clients page so you can link tenders to them.</p>}
      </form>
    </div>
  );
}
