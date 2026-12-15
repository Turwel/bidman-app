'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useWorkspace } from '@/components/Workspace';
import { hasProfile, importLink, matchesFor, type Opportunity } from '@/lib/match';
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

  if (!loaded) return <div className="empty">Loading…</div>;
  const chosen = clients[params.get('client') || ''] || profiled[0];
  const matches = chosen && feed ? matchesFor(chosen, feed.items, all, weaker ? 30 : 50) : [];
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

      {!profiled.length ? (
        <div className="card empty">
          <h2>No client profiles yet</h2>
          <p>On the Clients page, edit a client and choose their sectors, keywords and areas. Matching tenders then show here.</p>
          <Link className="btn" href="/clients">Go to clients</Link>
        </div>
      ) : (
        <>
          <div className="row mb">
            <div className="seg" role="tablist" aria-label="Client">
              {profiled.map((c) => (
                <button key={c.id} role="tab" aria-selected={chosen?.id === c.id} className={chosen?.id === c.id ? 'on' : ''} onClick={() => pick(c.id)}>
                  {c.name}{feed ? ` (${counts[c.id] ?? 0})` : ''}
                </button>
              ))}
            </div>
            <label className="note right" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={weaker} onChange={(e) => setWeaker(e.target.checked)} style={{ width: 'auto' }} />Show weaker matches
            </label>
          </div>

          {chosen && !hasProfile(chosen) && <div className="card mb warnbox">{chosen.name} has no opportunity profile. Edit them on the Clients page.</div>}

          <div className="card">
            {!feed && !error && <div className="empty">Loading Groundlark tenders…</div>}
            {feed && !matches.length && (
              <div className="empty">
                No open tenders match {chosen?.name} right now. Try more keywords or wider areas{weaker ? '' : ', or show weaker matches'}.
              </div>
            )}
            {matches.map(({ o, score, reasons, misses }) => {
              const d = daysTo(o.date ? o.date.slice(0, 10) : null);
              const fresh = o.seen && (daysTo(o.seen) ?? -99) >= -7;
              return (
                <div key={o.id} className="opp">
                  <div className="sc">{score}<small>match</small></div>
                  <div>
                    <h3>{o.title}</h3>
                    <div className="note">
                      {o.who}{o.place ? ` · ${o.place}` : ''} · {o.val ? money(o.val) : 'Value not stated'} · {o.src}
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
                    <Link className="btn s" href={importLink(o, chosen!.id)}><Icon name="plus" size={14} />Add to pipeline</Link>
                    {o.url && <a className="btn g s" href={o.url} target="_blank" rel="noopener noreferrer">View notice</a>}
                    <button className="btn g s" onClick={() => dismiss(o.id)}>Not for {chosen!.name.length > 14 ? 'them' : chosen!.name}</button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="note">Scores come from the profile: sector 40, keywords up to 40, area 20, value range 10. Tenders already in the pipeline are left out. Check every notice before you bid.</p>
        </>
      )}
    </>
  );
}
