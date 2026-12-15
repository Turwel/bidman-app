'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { questionsPct } from '@/lib/metrics';
import { daysTo, isLive } from '@/lib/utils';
import { useWorkspace } from './Workspace';
import { NewTenderDialog } from './NewTenderDialog';
import { Icon, type IconName } from './Icon';

export function Sidebar({ email }: { email: string }) {
  const { tenders, sync, clientName } = useWorkspace();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const live = Object.values(tenders)
    .filter((t) => isLive(t.stage))
    .sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9'));

  const nav = (href: string, label: string, icon: IconName) => (
    <Link className={`nav ${path.startsWith(href) ? 'on' : ''}`} href={href}><Icon name={icon} />{label}</Link>
  );

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <aside className="side">
      <div className="brand"><img src="/logo-light.png" alt="BIDMAN" /></div>
      {nav('/dashboard', 'Pipeline', 'pipeline')}
      {nav('/library', 'Bid library', 'library')}
      {nav('/clients', 'Clients', 'clients')}
      {nav('/reports', 'Win and loss', 'trophy')}
      {nav('/lessons', 'Lessons learned', 'bulb')}
      {nav('/opportunities', 'Opportunities', 'search')}
      {nav('/groundlark', 'Groundlark', 'map')}
      <button className="nav" onClick={() => setOpen(true)}><Icon name="plus" />New tender</button>
      <h4>Due soon</h4>
      <div className="qlinks">
        {live.length ? (
          live.map((t) => {
            const d = daysTo(t.deadline);
            const soon = d != null && d <= 7;
            return (
              <Link key={t.id} className="qlink" href={`/tenders/${t.id}`}>
                {t.title}
                <small className={soon ? 'soon' : ''}>
                  {d == null ? 'No deadline' : d < 0 ? 'Overdue' : `${d} days`} · {questionsPct(t.questions)}% ready
                </small>
                <small>{clientName(t.client_id) || t.buyer}</small>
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
        <button onClick={signOut}><Icon name="logout" size={14} />Sign out</button>
      </div>
      {open && <NewTenderDialog onClose={() => setOpen(false)} />}
    </aside>
  );
}
