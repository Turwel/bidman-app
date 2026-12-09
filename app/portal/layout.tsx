import { redirect } from 'next/navigation';
import { getProfile } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { SignOut } from '@/components/SignOut';

export const dynamic = 'force-dynamic';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await getProfile();
  if (!me) redirect('/login');
  let company = '';
  if (me.client_id) {
    const { data } = await supabaseServer().from('clients').select('name').eq('id', me.client_id).maybeSingle();
    company = data?.name || '';
  }
  return (
    <>
      <header className="portal-top">
        <img src="/logo.png" alt="BIDMAN" />
        <div>
          <b>Client portal</b>
          <div style={{ fontSize: 13, color: '#9aa7ba' }}>{company || me.email}</div>
        </div>
        <div className="right"><SignOut /></div>
      </header>
      <main style={{ margin: '0 auto' }}>{children}</main>
    </>
  );
}
