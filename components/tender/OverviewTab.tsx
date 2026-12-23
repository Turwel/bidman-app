'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { bidScore, compliancePct, predictedQuality, questionsPct, tasksPct } from '@/lib/metrics';
import { departmentLabel, suggestDepartments } from '@/lib/departments';
import { DepartmentPicker } from '../Departments';
import type { Tender } from '@/lib/types';
import { fmtDate } from '@/lib/utils';
import { useTender } from './useTender';
import { TenderFiles } from './TenderFiles';

type Field = keyof Tender;

export function OverviewTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const router = useRouter();
  const [confirmDel, setConfirmDel] = useState(false);
  if (!t) return null;
  const p = predictedQuality(t.questions);

  const guess = t.departments?.length ? [] : suggestDepartments(t.title, t.buyer);

  const fld = (f: Field, label: string, type = 'text') => (
    <div>
      <label htmlFor={`f-${f}`}>{label}</label>
      <input
        id={`f-${f}`}
        type={type}
        value={(t[f] as string | number | null) ?? ''}
        onChange={(e) => save({ [f]: f === 'value' ? Number(e.target.value) || 0 : e.target.value || (type === 'date' ? null : '') } as Partial<Tender>, type === 'date' || type === 'time' ? 200 : 700)}
      />
    </div>
  );

  const kpi = (label: string, value: string, pct?: number, sub?: string) => (
    <div className="card kpi">
      <div className="l">{label}</div><div className="v">{value}</div>
      {pct != null && <div className="bar"><i style={{ width: `${pct}%` }} /></div>}
      {sub && <div className="note">{sub}</div>}
    </div>
  );

  return (
    <>
      <div className="grid mb" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
        {kpi('Bid score', `${bidScore(t)}/30`, undefined, t.decision ? 'Decision: ' + (t.decision === 'bid' ? 'Bid' : 'No-bid') : 'No decision yet')}
        {kpi('Compliance', `${compliancePct(t.compliance)}%`, compliancePct(t.compliance))}
        {kpi('Answers in review or final', `${questionsPct(t.questions)}%`, questionsPct(t.questions))}
        {kpi('Plan tasks done', `${tasksPct(t.tasks)}%`, tasksPct(t.tasks))}
        {kpi('Predicted quality', p != null ? p + '%' : '—')}
      </div>
      <TenderFiles id={id} />
      <div className="card">
        <h2>Tender details</h2>
        <div className="f2">
          {fld('title', 'Tender title')}
          {fld('buyer', 'Buyer')}
          <div>
            <label htmlFor="f-client">Client (who you bid for)</label>
            <select id="f-client" value={t.client_id || ''} onChange={(e) => save({ client_id: e.target.value || null }, 200)}>
              <option value="">No client</option>
              {Object.values(ws.clients).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {fld('value', 'Estimated value (£)', 'number')}
          {fld('deadline', 'Deadline', 'date')}
          {fld('deadline_time', 'Deadline time', 'time')}
          {fld('portal', 'Portal / link')}
          {fld('procedure', 'Procedure')}
          {fld('weighting', 'Quality / price split, e.g. 60/40')}
          {fld('contract_length', 'Contract length')}
        </div>
        <div className="mt">
          <label>Department</label>
          <DepartmentPicker value={t.departments} onChange={(v) => save({ departments: v }, 200)} />
          <div className="note">
            AI uses this department&apos;s library items, and those of the whole company, in the answers.
            {guess.length > 0 && <> <button className="linkbtn" onClick={() => save({ departments: guess }, 200)}>Use the suggestion: {guess.map(departmentLabel).join(', ')}</button></>}
          </div>
        </div>
        <div className="mt">
          <label htmlFor="f-notes">Notes, clarifications and key facts</label>
          <textarea id="f-notes" rows={5} value={t.notes || ''} onChange={(e) => save({ notes: e.target.value })} />
        </div>
        <div className="row mt">
          <span className="note">Created {fmtDate(t.created_at)}</span>
          <button
            className="btn r s right"
            onClick={async () => {
              if (!confirmDel) return setConfirmDel(true);
              await ws.deleteTender(id);
              router.push('/dashboard');
            }}
          >
            {confirmDel ? 'Click again to delete for good' : 'Delete tender'}
          </button>
        </div>
      </div>
    </>
  );
}
