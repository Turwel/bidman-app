'use client';
import { cleanDepartments, DEPARTMENTS, type Department } from '@/lib/departments';
import { Icon } from './Icon';

/** One button per department; more than one can be on. */
export function DepartmentPicker({ value, onChange, label = 'Department' }: { value?: string[] | null; onChange: (v: Department[]) => void; label?: string }) {
  const on = cleanDepartments(value);
  return (
    <div className="chips" role="group" aria-label={label} style={{ margin: 0 }}>
      {DEPARTMENTS.map((d) => {
        const sel = on.includes(d.id);
        return (
          <button key={d.id} type="button" className={`chipb ${sel ? 'on' : ''}`} aria-pressed={sel} title={`${d.services}; ${d.where}`}
            onClick={() => onChange(cleanDepartments(sel ? on.filter((x) => x !== d.id) : [...on, d.id]))}>
            {sel && <Icon name="check" size={13} />}{d.lead} · {d.name}
          </button>
        );
      })}
    </div>
  );
}
