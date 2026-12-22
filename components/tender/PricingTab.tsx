'use client';
import { Fragment, useRef, useState } from 'react';
import { postJSON } from '@/lib/aiClient';
import type { PriceItem, PriceScope, Tender } from '@/lib/types';
import { downloadFile, rid, slug } from '@/lib/utils';
import { itemQty } from '@/lib/takeoff';
import { Icon } from '../Icon';
import { useTender } from './useTender';

type Found = Omit<PriceItem, 'id' | 'rate' | 'note'>;
const SCOPE: Record<PriceScope, [string, string]> = { in: ['In scope', 'ok'], check: ['To check', 'w'], out: ['Out of scope', ''] };
const HAND = 'Set by hand';
const key = (x: { file: string; code: string; desc: string }) => `${x.file}|${x.code}|${x.desc}`;
const money = (n: number) => '£' + n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

/**
 * The items of the contractor's pricing forms, sorted into this package's scope. Rates are entered here by hand
 * (never by AI) and can be copied back into the contractor's form.
 */
export function PricingTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<PriceScope | 'all'>('check');
  const [q, setQ] = useState('');
  if (!t) return null;

  const items = t.pricing || [];
  const n = (s: PriceScope) => items.filter((x) => x.scope === s).length;
  const inScope = items.filter((x) => x.scope === 'in');
  const rated = inScope.filter((x) => x.rate != null && x.rate > 0).length;
  const qtyOf = (x: PriceItem) => itemQty(t!, x.id);
  const measured = inScope.filter((x) => qtyOf(x));
  const total = measured.reduce((s, x) => s + (x.rate || 0) * (qtyOf(x)?.qty || 0), 0);
  const asksTime = /time charge|daywork|hourly|day rate/i.test(t.package?.instructions || '') ;
  const hasTime = items.some((x) => /^(hr|hrs|hour|day|days|week|wk)$/i.test(x.unit));

  async function read() {
    setBusy(true);
    try {
      await ws.whenSaved(id);
      const r = await postJSON<{ items: Found[]; skipped: string[] }>('/api/ai/pricing-items', { tenderId: id });
      // Keep what was decided or entered before: scope set by hand, rates and notes.
      const before = new Map((latest.current?.pricing || []).map((x) => [key(x), x]));
      const next = r.items.map((x): PriceItem => {
        const old = before.get(key(x));
        return old
          ? { ...x, id: old.id, rate: old.rate, note: old.note, ...(old.reason === HAND ? { scope: old.scope, reason: HAND } : {}) }
          : { ...x, id: rid(), rate: null, note: '' };
      });
      save({ pricing: next }, 50);
      ws.toast(`${next.length} items read${r.skipped.length ? '. Not read: ' + r.skipped.join('; ') : ''}`);
      setShow(next.some((x) => x.scope === 'check') ? 'check' : 'in');
    } catch (e) {
      ws.toast('Could not read the forms: ' + (e as Error).message);
    }
    setBusy(false);
  }

  function set(itemId: string, patch: Partial<PriceItem>, delay = 500) {
    const now = latest.current?.pricing || [];
    save({ pricing: now.map((x) => (x.id === itemId ? { ...x, ...patch } : x)) }, delay);
  }

  function exportCsv() {
    const rows = [['Form', 'Section', 'Item', 'Description', 'Unit', 'Rate (£)', 'Measured quantity', 'Total (£)', 'Note'], ...inScope.map((x) => {
      const q = qtyOf(x)?.qty;
      return [x.file, x.section, x.code, x.desc, x.unit, x.rate ?? '', q ?? '', q != null && x.rate ? Math.round(q * x.rate * 100) / 100 : '', x.note];
    })];
    const csv = rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
    downloadFile(slug(t!.title) + '_rates.csv', csv, 'text/csv');
  }

  const words = q.trim().toLowerCase();
  const shown = items.filter((x) => (show === 'all' || x.scope === show) && (!words || `${x.code} ${x.desc} ${x.section}`.toLowerCase().includes(words)));
  let lastGroup = '';

  return (
    <>
      <div className="card mb">
        <div className="row">
          <h2 style={{ margin: 0 }} className="grow">Pricing forms</h2>
          {items.length > 0 && <button className="btn g s" onClick={exportCsv} disabled={!inScope.length}><Icon name="download" size={15} />Download rates (CSV)</button>}
          <button className="btn s" onClick={read} disabled={busy}><Icon name="spark" size={15} />{busy ? 'Reading the forms…' : items.length ? 'Read again' : 'Read the pricing forms'}</button>
        </div>
        <p className="note" style={{ margin: '4px 0 0' }}>
          Lists every item in the Excel pricing forms uploaded on the Overview tab and sorts them into this package&apos;s scope. You decide the scope of anything marked to check. Rates are entered by you, never by AI; download them to copy into the contractor&apos;s form.
          {busy ? ' This takes about a minute.' : ''}
        </p>
        {items.length > 0 && (
          <div className="price-sum">
            <span><b>{n('in')}</b> in scope</span>
            <span><b>{n('check')}</b> to check</span>
            <span><b>{n('out')}</b> out of scope</span>
            <span className="grow" />
            <span><b>{rated}</b> of {inScope.length} in-scope items rated</span>
            {measured.length > 0 && <span><b>{measured.length}</b> measured · <b>{money(total)}</b> priced from measurements</span>}
          </div>
        )}
        {items.length > 0 && asksTime && !hasTime && (
          <div className="datenote ask mt">
            <Icon name="alert" size={15} />
            <span>The package asks for time charge rates, but the forms have no hourly or daily items. Ask the contractor where to give them, or add them to the quote.</span>
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="card scroll">
          <div className="row mb">
            <div className="seg" role="tablist" aria-label="Show">
              {(['check', 'in', 'out', 'all'] as const).map((s) => (
                <button key={s} role="tab" aria-selected={show === s} className={show === s ? 'on' : ''} onClick={() => setShow(s)}>
                  {s === 'all' ? `All (${items.length})` : `${SCOPE[s][0]} (${n(s)})`}
                </button>
              ))}
            </div>
            <input type="search" aria-label="Search items" placeholder="Search items" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
          </div>
          {shown.length ? (
            <table className="price">
              <thead><tr><th style={{ width: 96 }}>Item</th><th>Description</th><th style={{ width: 56 }}>Unit</th><th style={{ width: 140 }}>Scope</th><th style={{ width: 120 }}>Rate (£)</th><th style={{ width: 110 }}>Measured</th><th style={{ width: 200 }}>Note</th></tr></thead>
              <tbody>
                {shown.map((x) => {
                  const group = `${x.file} · ${x.section}`;
                  const head = group !== lastGroup;
                  lastGroup = group;
                  return (
                    <Fragment key={x.id}>
                      {head && <tr className="price-group"><td colSpan={7}>{x.section}<span className="note"> · {x.file}</span></td></tr>}
                      <tr>
                        <td className="note">{x.code}</td>
                        <td>{x.desc}{x.reason && <div className="note">{x.reason}</div>}</td>
                        <td>{x.unit}</td>
                        <td>
                          <select value={x.scope} aria-label={`Scope of ${x.code}`} onChange={(e) => set(x.id, { scope: e.target.value as PriceScope, reason: HAND }, 200)}>
                            {(['in', 'check', 'out'] as const).map((s) => <option key={s} value={s}>{SCOPE[s][0]}</option>)}
                          </select>
                        </td>
                        <td>
                          {x.scope === 'out' ? <span className="note">–</span> : (
                            <input type="number" min={0} step="0.001" inputMode="decimal" aria-label={`Rate for ${x.code}`} defaultValue={x.rate ?? ''}
                              onBlur={(e) => { const v = e.target.value.trim(); set(x.id, { rate: v === '' ? null : Number(v) }, 300); }} />
                          )}
                        </td>
                        <td>{(() => {
                          const q = qtyOf(x);
                          if (!q) return <span className="note">–</span>;
                          return <span title={`From ${q.marks} measurement${q.marks === 1 ? '' : 's'} on the Measure tab${q.unscaled ? `; ${q.unscaled} without a scale left out` : ''}`}>
                            <b>{q.qty.toLocaleString('en-GB')}</b>{q.margin > 2 && <span className="note"> ±{q.margin}%</span>}{x.rate ? <div className="note">{money(q.qty * x.rate)}</div> : null}{q.unscaled ? <div className="note">scale missing</div> : null}
                          </span>;
                        })()}</td>
                        <td><input defaultValue={x.note} aria-label={`Note for ${x.code}`} onBlur={(e) => e.target.value !== x.note && set(x.id, { note: e.target.value }, 300)} /></td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          ) : <div className="empty">Nothing to show here.</div>}
          {inScope.some((x) => x.rate) && (
            <p className="note">Rates entered so far run from {money(Math.min(...inScope.filter((x) => x.rate).map((x) => x.rate!)))} to {money(Math.max(...inScope.filter((x) => x.rate).map((x) => x.rate!)))}. Check each one against the form&apos;s rate breakdown columns before you send the quote.</p>
          )}
        </div>
      )}
    </>
  );
}
