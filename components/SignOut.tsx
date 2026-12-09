'use client';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

export function SignOut() {
  const router = useRouter();
  return (
    <button className="signout" onClick={async () => { await supabaseBrowser().auth.signOut(); router.replace('/login'); router.refresh(); }}>
      Sign out
    </button>
  );
}
