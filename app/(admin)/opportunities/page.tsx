'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useWorkspace } from '@/components/Workspace';
import { closed, hasProfile, importLink, inPipeline, matchesFor, type Match, type Opportunity } from '@/lib/match';
import { REGIONS, regionOf } from '@/lib/regions';
import { daysTo, fmtDate, money } from '@/lib/utils';
import { Icon } from '@/components/Icon';

type Feed = { asof: string | null; items: Opportunity[] };

/** Groundlark's open tenders, matched to each client's opportunity profile. */
export default function OpportunitiesPage() {
  const { clients, tenders, loaded, saveClient, toast } = useWorkspace();
  const params = useSearchParams();
  const router = useRouter();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [weaker, setWeaker] = useState(false);
  const [region, setRegion] = useState('');
  const [place, setPlace] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    fetch('/api/opportunities')
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Could not load'); return d as Feed; })
      .then(setFeed)
      .catch((e: Error) => setError(e.message));
  }, []);

  const list = useMemo(() => Object.values(clients).sort((a, b) => a.name.localeCompare(b.name)), [clients]);
  const all = useMemo(() => Object.values(tenders), [tenders]);
  const profiled = list.filter(hasProfile);
  const counts = useMemo(
    () => Object.fromEntries(profiled.map((c) => [c.id, feed ? matchesFor(c, feed.items, all).length : 0])),
    [profiled, feed, all],
  );

  // Open tenders not yet in the pipeline, for the "All tenders" view and the filter lists.
  const open = useMemo(() => (feed ? feed.items.filter((o) => !closed(o) && !inPipeline(o, all)) : []), [feed, all]);
  const regionsHere = useMemo(() => REGIONS.filter((r) => open.some((o) => regionOf(o.pc) === r)), [open]);
  const placesHere = useMemo(
    () => Array.from(new Set(open.filter((o) => !region || regionOf(o.pc) === region).map((o) => o.place).filter(Boolean))).sort(),
    [open, region],
  );

  if (!loaded) return <div className="empty">Loading…</div>;
  const asked = params.get('client') || '';
  const showAll = asked === 'all' || !profiled.length;
  const chosen = showAll ? undefined : clients[asked] || profiled[0];
  const base: Match[] = showAll
    ? [...open].sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map((o) => ({ o, score: 0, reasons: [], misses: [] }))
    : chosen && feed ? matchesFor(chosen, feed.items, all, weaker ? 30 : 50) : [];
  // Region comes from the notice postcode, the city or district from its place; the search also reads buyer, postcode and title.
  const words = q.trim().toLowerCase();
  const matches = base.filter(({ o }) =>
    (!region || regionOf(o.pc) === region) &&
    (!place || o.place === place) &&
    (!words || `${o.place} ${o.pc} ${o.who} ${o.title}`.toLowerCase().includes(words)));
  const filtered = !!(region || place || words);
  const clear = () => { setRegion(''); setPlace(''); setQ(''); };
  const pick = (id: string) => router.replace(`/opportunities?client=${id}`, { scroll: false });

  async function dismiss(id: string) {
    if (!chosen) return;
    await saveClient({ id: chosen.id, dismissed: [...(chosen.dismissed || []), id] });
    toast('Set aside for ' + chosen.name);
  }

  return (
    <>
      <div className="top">
        <div>
          <h1>Opportunities</h1>
          <div className="sub">Open tenders from Groundlark that fit each client&apos;s profile.{feed?.asof ? ` Updated ${fmtDate(feed.asof)}.` : ''}</div>
        </div>
      </div>

      {error && <div className="card mb warnbox">{error}</div>}

      {!profiled.length && (
        <div className="card mb warnbox">
          <span>No client profiles yet, so every open tender is shown. To see matches for a client, edit them on the <Link href="/clients">Clients page</Link> and choose their sectors, keywords and areas.</span>
        </div>
      )}
        <>
          <div className="row mb">
            <div className="seg" role="tablist" aria-label="Client">
              <button role="tab" aria-selected={showAll} className={showAll ? 'on' : ''} onClick={() => pick('all')}>
                All tenders{feed ? ` (${open.length})` : ''}
              </button>
              {profiled.map((c) => (
                <button key={c.id} role="tab" aria-selected={chosen?.id === c.id} className={chosen?.id === c.id ? 'on' : ''} onClick={() => pick(c.id)}>
                  {c.name}{feed ? ` (${counts[c.id] ?? 0})` : ''}
                </button>
              ))}
            </div>
            {!showAll && (
              <label className="note right" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={weaker} onChange={(e) => setWeaker(e.target.checked)} style={{ width: 'auto' }} />Show weaker matches
              </label>
            )}
          </div>

          <div className="row mb oppfilter">
            <select aria-label="Region" value={region} onChange={(e) => { setRegion(e.target.value); setPlace(''); }}>
              <option value="">All regions</option>
              {regionsHere.map((r) => <option key={r}>{r}</option>)}
            </select>
            <select aria-label="City or district" value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">{region ? `All of ${region}` : 'All cities and districts'}</option>
              {placesHere.map((x) => <option key={x}>{x}</option>)}
            </select>
            <input type="search" aria-label="Search place, postcode or buyer" placeholder="Search place, postcode or buyer" value={q} onChange={(e) => setQ(e.target.value)} />
            {filtered && <button className="linkbtn" onClick={clear}>Clear filters</button>}
            {filtered && feed && <span className="note right">{matches.length} of {base.length} shown</span>}
          </div>

          {!showAll && chosen && !hasProfile(chosen) && <div className="card mb warnbox">{chosen.name} has no opportunity profile. Edit them on the Clients page.</div>}

          <div className="card">
            {!feed && !error && <div className="empty">Loading Groundlark tenders…</div>}
            {feed && !matches.length && (
              <div className="empty">
                {filtered && base.length
                  ? <>No tenders in this area. <button className="linkbtn" onClick={clear}>Clear filters</button></>
                  : showAll ? 'No open tenders in the Groundlark feed right now.'
                  : `No open tenders match ${chosen?.name} right now. Try more keywords or wider areas${weaker ? '' : ', or show weaker matches'}.`}
              </div>
            )}
            {matches.map(({ o, score, reasons, misses }) => {
              const d = daysTo(o.date ? o.date.slice(0, 10) : null);
              const fresh = o.seen && (daysTo(o.seen) ?? -99) >= -7;
              return (
                <div key={o.id} className="opp">
                  {showAll ? <div className="sc">{d != null && d >= 0 ? d : '–'}<small>{d === 1 ? 'day left' : 'days left'}</small></div> : <div className="sc">{score}<small>match</small></div>}
                  <div>
                    <h3>{o.title}</h3>
                    <div className="note">
                      {o.who}{o.place ? ` · ${o.place}` : ''}{regionOf(o.pc) ? ` (${regionOf(o.pc)})` : ''} · {o.val ? money(o.val) : 'Value not stated'} · {o.src}
                    </div>
                    <div className="why">
                      {fresh && <span className="pill ok">New</span>}
                      {o.date && <span className={`pill ${d != null && d <= 7 ? 'w' : ''}`}>{d != null && d >= 0 ? (d === 0 ? 'Closes today' : `Closes in ${d} days`) : 'Closing'} · {fmtDate(o.date)}</span>}
                      {reasons.map((r) => <span key={r} className="pill">{r}</span>)}
                      {misses.map((r) => <span key={r} className="pill w">{r}</span>)}
                    </div>
                    {o.desc && <details><summary>Description</summary><p className="note">{o.desc}</p></details>}
                  </div>
                  <div className="acts">
                    <Link className="btn s" href={importLink(o, chosen?.id || '')}><Icon name="plus" size={14} />Add to pipeline</Link>
                    {o.url && <a className="btn g s" href={o.url} target="_blank" rel="noopener noreferrer">View notice</a>}
                    {chosen && <button className="btn g s" onClick={() => dismiss(o.id)}>Not for {chosen.name.length > 14 ? 'them' : chosen.name}</button>}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="note">{showAll ? 'Every open tender in the feed, closing soonest first.' : 'Scores come from the profile: sector 40, keywords up to 40, area 20, value range 10.'} Regions come from the notice postcode. Tenders already in the pipeline are left out. Check every notice before you bid.</p>
        </>
    </>
  );
}
