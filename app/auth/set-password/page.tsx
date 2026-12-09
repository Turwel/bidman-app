'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function SetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Invite links can arrive with the session in the URL hash (implicit flow).
    const sb = supabaseBrowser();
    const h = new URLSearchParams(window.location.hash.slice(1));
    const access_token = h.get('access_token');
    const refresh_token = h.get('refresh_token');
    if (access_token && refresh_token) {
      sb.auth.setSession({ access_token, refresh_token }).then(() => history.replaceState(null, '', '/auth/set-password'));
    }
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 10) return setError('Use at least 10 characters.');
    if (password !== confirm) return setError('The passwords do not match.');
    setBusy(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setBusy(false);
    if (error) return setError(error.message);
    router.replace('/');
    router.refresh();
  }

  return (
    <div className="auth">
      <form className="card" onSubmit={save}>
        <div className="brand">
          <picture>
            <source srcSet="/logo-light.png" media="(prefers-color-scheme: dark)" />
            <img src="/logo.png" alt="BIDMAN" />
          </picture>
        </div>
        <h1 style={{ fontSize: 24 }}>Set your password</h1>
        <div>
          <label htmlFor="pw">New password</label>
          <input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div>
          <label htmlFor="pw2">Confirm password</label>
          <input id="pw2" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        {error && <div className="err">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
      </form>
    </div>
  );
}
