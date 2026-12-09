'use client';
import { useState } from 'react';
import { tasksPct } from '@/lib/metrics';
import { buildPlan } from '@/lib/plan';
import { fmtDate, rid, today } from '@/lib/utils';
import { useTender } from './useTender';

export function PlanTab({ id }: { id: string }) {
  const { t, save, setItem, removeItem } = useTender(id);
  const [confirm, setConfirm] = useState(false);
  if (!t) return null;
  const k = t.tasks || [];
  const now = today().getTime();
  const start = Math.min(...k.map((x) => new Date(x.start || now).getTime()), now);
  const end = Math.max(...k.map((x) => new Date(x.end || now).getTime()), t.deadline ? new Date(t.deadline).getTime() : now + 864e5 * 14);
  const span = Math.max(1, end - start);
  const pos = (d: string | number) => Math.max(0, Math.min(100, ((new Date(d).getTime() - start) / span) * 100));

  function generate() {
    if (k.length && !confirm) return setConfirm(true);
    setConfirm(false);
    save({ tasks: buildPlan(t!.deadline) }, 200);
  }

  return (
    <>
      <div className="card mb">
        <div className="row">
          <div><b>{tasksPct(k)}% of tasks done</b><div className="note">Working back from the deadline{t.deadline ? ' of ' + fmtDate(t.deadline) : ''}.</div></div>
          <button className="btn g s right" onClick={generate}>{confirm ? 'Click again to replace the plan' : 'Build plan from deadline'}</button>
          <button className="btn g s" onClick={() => save({ tasks: [...k, { id: rid(), name: '', owner: '', start: '', end: '', done: false }] }, 200)}>＋ Add task</button>
        </div>
      </div>
      <div className="card scroll">
        {k.length ? (
          <>
            <table>
              <thead><tr><th style={{ width: 44 }}>Done</th><th>Task</th><th style={{ width: 140 }}>Owner</th><th style={{ width: 150 }}>Start</th><th style={{ width: 150 }}>End</th><th style={{ minWidth: 200 }}>Timeline</th><th style={{ width: 40 }} /></tr></thead>
              <tbody>
                {k.map((x, i) => (
                  <tr key={x.id || i}>
                    <td><input type="checkbox" checked={!!x.done} style={{ width: 22, height: 22 }} onChange={(e) => setItem('tasks', i, 'done', e.target.checked, 300)} /></td>
                    <td><input value={x.name} onChange={(e) => setItem('tasks', i, 'name', e.target.value)} /></td>
                    <td><input value={x.owner} onChange={(e) => setItem('tasks', i, 'owner', e.target.value)} /></td>
                    <td><input type="date" value={x.start} onChange={(e) => setItem('tasks', i, 'start', e.target.value, 300)} /></td>
                    <td><input type="date" value={x.end} onChange={(e) => setItem('tasks', i, 'end', e.target.value, 300)} /></td>
                    <td>
                      <div className="lane">
                        {x.start && x.end && <i className={x.done ? 'd' : ''} style={{ left: `${pos(x.start)}%`, width: `${Math.max(2, pos(x.end) - pos(x.start))}%` }} />}
                        <span className="now" style={{ left: `${pos(now)}%` }} />
                      </div>
                    </td>
                    <td><button className="x" aria-label="Remove" onClick={() => removeItem('tasks', i)}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note">The red line marks today.</p>
          </>
        ) : (
          <div className="empty">No plan yet. Build one from the deadline in one click.</div>
        )}
      </div>
    </>
  );
}
