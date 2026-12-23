'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useWorkspace } from './Workspace';
import { postJSON } from '@/lib/aiClient';
import { suggestDepartments, type Department } from '@/lib/departments';
import { DepartmentPicker } from './Departments';
import type { PackageInfo, Tender } from '@/lib/types';
import { Icon } from './Icon';

type ReadPackage = PackageInfo & { deadline: string; deadline_time: string; instructions: string[] };

/** `initial` prefills the form, for example from a notice sent over by Groundlark. */
export function NewTenderDialog({ onClose, initial, heading = 'New tender', intro }: {
  onClose: () => void;
  initial?: Partial<Tender>;
  heading?: string;
  intro?: React.ReactNode;
}) {
  const { clients, createTender, toast } = useWorkspace();
  const router = useRouter();
  const first = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<'tender' | 'package'>(initial?.kind || 'tender');
  const [v, setV] = useState<Partial<Tender>>(initial || {});
  // The form fields are uncontrolled; a new key redraws them with the values read from the portal page.
  const [formKey, setFormKey] = useState(0);
  const [depts, setDepts] = useState<Department[]>([]);
  const [page, setPage] = useState('');
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState<ReadPackage | null>(null);

  useEffect(() => {
    first.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  async function readPage() {
    setReading(true);
    try {
      const r = await postJSON<ReadPackage>('/api/ai/read-package', { text: page });
      setRead(r);
      setV((x) => ({
        ...x,
        title: [r.number, r.title].filter(Boolean).join(' ') + (r.project ? ` (${r.project})` : '') || x.title,
        buyer: r.contractor || x.buyer,
        deadline: r.deadline || x.deadline,
        deadline_time: r.deadline_time || x.deadline_time,
      }));
      setFormKey((k) => k + 1);
      if (!r.deadline) toast('No end date found on the page. Enter it from the portal.');
    } catch (e) {
      toast('Could not read the page: ' + (e as Error).message);
    }
    setReading(false);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const pkg: PackageInfo | undefined = kind === 'package'
      ? {
          contractor: f.buyer || '',
          end_client: f.end_client || '',
          number: read?.number || '',
          title: read?.title || '',
          project: read?.project || '',
          type: read?.type || '',
          released: read?.released || '',
          fixed_until: f.fixed_until || '',
          instructions: (read?.instructions || []).join('\n'),
          portal_text: page.trim(),
        }
      : undefined;
    const id = await createTender({
      title: f.title || 'Untitled tender',
      buyer: f.buyer,
      client_id: f.client_id || null,
      departments: depts.length ? depts : suggestDepartments(f.title, f.buyer),
      deadline: f.deadline || null,
      deadline_time: f.deadline_time || '',
      value: Number(f.value) || 0,
      portal: f.portal,
      procedure: f.procedure,
      weighting: f.weighting,
      notes: f.notes,
      ...(pkg ? { kind: 'package' as const, package: pkg } : {}),
    });
    onClose();
    if (id) router.push(`/tenders/${id}`);
  }

  const pkg = kind === 'package';
  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="card" onSubmit={submit} style={{ color: 'var(--ink)' }}>
        <h2>{heading}</h2>
        {intro}
        {!initial && (
          <div className="seg mb" role="tablist" aria-label="Kind of tender">
            <button type="button" role="tab" aria-selected={!pkg} className={!pkg ? 'on' : ''} onClick={() => setKind('tender')}>Public tender</button>
            <button type="button" role="tab" aria-selected={pkg} className={pkg ? 'on' : ''} onClick={() => setKind('package')}>Subcontract package</button>
          </div>
        )}
        {pkg && (
          <div className="ai mb">
            <label htmlFor="portal-page">Package page from the contractor&apos;s portal</label>
            <textarea id="portal-page" rows={5} value={page} onChange={(e) => setPage(e.target.value)}
              placeholder="Copy the package information page (title, project, end date, what to price) and paste it here." />
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="btn s" onClick={readPage} disabled={reading || page.trim().length < 40}>
                <Icon name="spark" size={15} />{reading ? 'Reading the page…' : 'Fill from the page'}
              </button>
              <span className="note">The end date is taken only if the page states it. Check every field before you create the package.</span>
            </div>
            {read && read.instructions.length > 0 && (
              <ul className="facts mt">{read.instructions.map((x) => <li key={x}>{x}</li>)}</ul>
            )}
          </div>
        )}
        <div className="f2" key={formKey}>
          <div style={{ gridColumn: '1/-1' }}><label>{pkg ? 'Package title' : 'Tender title'}</label><input ref={first} name="title" required defaultValue={v.title || ''} /></div>
          <div><label>{pkg ? 'Main contractor' : 'Buyer'}</label><input name="buyer" defaultValue={v.buyer || ''} /></div>
          <div>
            <label>Client (who you bid for)</label>
            <select name="client_id" defaultValue={v.client_id || ''}>
              <option value="">No client</option>
              {Object.values(clients).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {pkg && <div><label>End client</label><input name="end_client" placeholder="The contractor's client, such as a council" defaultValue={read?.end_client || ''} /></div>}
          {pkg && <div><label>Rates fixed until</label><input name="fixed_until" defaultValue={read?.fixed_until || ''} /></div>}
          <div><label>{pkg ? 'Quote deadline (portal end date)' : 'Deadline'}</label><input type="date" name="deadline" defaultValue={v.deadline || ''} /></div>
          <div><label>Time</label><input type="time" name="deadline_time" defaultValue={v.deadline_time ?? '12:00'} /></div>
          {!pkg && <div><label>Estimated value (£)</label><input type="number" name="value" defaultValue={v.value || ''} /></div>}
          <div><label>Portal / link</label><input name="portal" defaultValue={v.portal || ''} /></div>
          {!pkg && <div><label>Procedure</label><input name="procedure" placeholder="Open, competitive flexible…" defaultValue={v.procedure || ''} /></div>}
          {!pkg && <div><label>Quality / price</label><input name="weighting" placeholder="60/40" /></div>}
        </div>
        <div className="mt"><label>Department</label><DepartmentPicker value={depts} onChange={setDepts} /><div className="note">Leave empty and it is suggested from the title and buyer. You can change it later.</div></div>
        <div className="mt"><label>Notes</label><textarea name="notes" rows={v.notes ? 8 : 3} defaultValue={v.notes || ''} key={'n' + formKey} /></div>
        <div className="row mt">
          <button className="btn" type="submit">{pkg ? 'Create package' : 'Create tender'}</button>
          <button className="btn g" type="button" onClick={onClose}>Cancel</button>
        </div>
        {!Object.keys(clients).length && <p className="note">Tip: add clients on the Clients page so you can link tenders to them.</p>}
      </form>
    </div>
  );
}
