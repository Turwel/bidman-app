'use client';
import { useState } from 'react';
import { tasksPct } from '@/lib/metrics';
import { buildPlan } from '@/lib/plan';
import { postJSON } from '@/lib/aiClient';
import type { Task } from '@/lib/types';
import { Icon } from '../Icon';
import { fmtDate, rid, today } from '@/lib/utils';
import { useTender } from './useTender';

export function PlanTab({ id }: { id: string }) {
  const { t, save, setItem, removeItem, ws } = useTender(id);
  const [confirm, setConfirm] = useState(false);
  const [confirmAi, setConfirmAi] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [warning, setWarning] = useState('');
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

  /** Asks AI for a plan that fits this tender: its questions, open evidence and known dates. */
  async function aiPlan() {
    if (!t!.deadline) return ws.toast('Set the deadline on the Overview tab first');
    if (k.length && !confirmAi) return setConfirmAi(true);
    setConfirmAi(false);
    setPlanning(true);
    try {
      const r = await postJSON<{ tasks: Task[]; warning: string }>('/api/ai/plan', { tenderId: id });
      if (!r.tasks.length) ws.toast('AI returned no tasks. Try again.');
      else { save({ tasks: r.tasks }, 200); ws.toast(`${r.tasks.length} tasks planned`); }
      setWarning(r.warning || '');
    } catch (e) {
      ws.toast('AI error: ' + (e as Error).message);
    }
    setPlanning(false);
  }

  return (
    <>
      <div className="card mb">
        <div className="row">
          <div><b>{tasksPct(k)}% of tasks done</b><div className="note">Working back from the deadline{t.deadline ? ' of ' + fmtDate(t.deadline) : ''}.</div></div>
          <button className="btn s right" onClick={aiPlan} disabled={planning}><Icon name="spark" size={15} />{planning ? 'Planning…' : confirmAi ? 'Click again to replace the plan' : 'Plan with AI'}</button>
          <button className="btn g s" onClick={generate}>{confirm ? 'Click again to replace the plan' : 'Standard plan'}</button>
          <button className="btn g s" onClick={() => save({ tasks: [...k, { id: rid(), name: '', owner: '', start: '', end: '', done: false }] }, 200)}>＋ Add task</button>
        </div>
      </div>
      {warning && <div className="card mb warnbox"><Icon name="alert" size={16} />{warning}</div>}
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
          <div className="empty">No plan yet. Plan with AI to fit this tender, or use the standard plan.</div>
        )}
      </div>
    </>
  );
}
