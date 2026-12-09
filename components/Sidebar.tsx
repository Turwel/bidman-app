'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { daysTo, isLive } from '@/lib/utils';
import { useWorkspace } from './Workspace';
import { NewTenderDialog } from './NewTenderDialog';

export function Sidebar({ email }: { email: string }) {
  const { tenders, sync, clientName } = useWorkspace();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const live = Object.values(tenders)
    .filter((t) => isLive(t.stage))
    .sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));

  const nav = (href: string, label: string) => (
    <Link className={`nav ${path.startsWith(href) ? 'on' : ''}`} href={href}>{label}</Link>
  );

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <aside className="side">
      <div className="brand"><img src="/logo.png" alt="BIDMAN" /></div>
      {nav('/dashboard', '▤ Dashboard')}
      {nav('/clients', '◎ Clients')}
      {nav('/library', '▥ Bid library')}
      <button className="nav" onClick={() => setOpen(true)}>＋ New tender</button>
      <h4>Live tenders</h4>
      <div className="qlinks">
        {live.length ? (
          live.map((t) => {
            const d = daysTo(t.deadline);
            return (
              <Link key={t.id} className="qlink" href={`/tenders/${t.id}`}>
                {t.title}
                <small>{clientName(t.client_id) || t.buyer} · {d == null ? 'no deadline' : `${d} days`}</small>
              </Link>
            );
          })
        ) : (
          <div className="qlink"><small>No live tenders</small></div>
        )}
      </div>
      <div className="sidefoot">
        <span>{sync}</span>
        <span>{email}</span>
        <button onClick={signOut}>Sign out</button>
      </div>
      {open && <NewTenderDialog onClose={() => setOpen(false)} />}
    </aside>
  );
}
