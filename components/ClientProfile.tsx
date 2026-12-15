'use client';
import { SECTORS } from '@/lib/match';
import type { Client } from '@/lib/types';

export type Profile = Pick<Client, 'sectors' | 'keywords' | 'exclude' | 'regions' | 'min_value' | 'max_value'>;

/** What a client bids for. Groundlark notices are matched against it. */
export function ClientProfile({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const sectors = value.sectors || [];
  const set = (p: Partial<Profile>) => onChange({ ...value, ...p });
  return (
    <fieldset className="profile">
      <legend>Opportunity profile</legend>
      <p className="note" style={{ marginTop: 0 }}>Used to pick the Groundlark tenders that suit this client. Choose sectors or add keywords; the rest narrows the list.</p>
      <label>Sectors</label>
      <div className="chips">
        {SECTORS.map((s) => {
          const on = sectors.includes(s);
          return <button type="button" key={s} className={`chipb ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set({ sectors: on ? sectors.filter((x) => x !== s) : [...sectors, s] })}>{s}</button>;
        })}
      </div>
      <div className="f2 mt">
        <div><label>Keywords (comma separated)</label><input value={value.keywords || ''} placeholder="grounds maintenance, tree works, cemeteries" onChange={(e) => set({ keywords: e.target.value })} /></div>
        <div><label>Leave out tenders whose title mentions</label><input value={value.exclude || ''} placeholder="asbestos, catering" onChange={(e) => set({ exclude: e.target.value })} /></div>
        <div><label>Areas: postcode areas or place names</label><input value={value.regions || ''} placeholder="MK, LU, Bedford, Northampton" onChange={(e) => set({ regions: e.target.value })} /></div>
        <div className="f2" style={{ gap: 10 }}>
          <div><label>Minimum value (£)</label><input type="number" min={0} value={value.min_value || ''} onChange={(e) => set({ min_value: Number(e.target.value) || 0 })} /></div>
          <div><label>Maximum value (£)</label><input type="number" min={0} value={value.max_value || ''} onChange={(e) => set({ max_value: Number(e.target.value) || 0 })} /></div>
        </div>
      </div>
      <p className="note">Tenders with no stated value are always kept. Leave the areas empty to search the whole UK.</p>
    </fieldset>
  );
}
