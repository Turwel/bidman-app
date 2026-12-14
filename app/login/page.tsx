'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { Icon } from '@/components/Icon';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError(error.message);
    const next = new URLSearchParams(window.location.search).get('next') || '/';
    router.replace(/^\/(?![\/\\])/.test(next) ? next : '/');
    router.refresh();
  }

  async function reset() {
    if (!email) return setError('Enter your email first');
    setError('');
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/auth/set-password`,
    });
    if (error) setError(error.message);
    else setInfo('Check your inbox for a link to set a new password.');
  }

  return (
    <div className="auth split-auth">
      <section className="auth-hero">
        <div className="brand"><img src="/logo-light.png" alt="BIDMAN" /></div>
        <div className="auth-copy">
          <div className="kicker">Bid workspace</div>
          <h1>Every tender, from go or no-go to the final upload.</h1>
          <p>Compliance, answers, evidence and client reporting in one calm place.</p>
        </div>
        <ul className="auth-points">
          <li><Icon name="check" />Compliance tracked</li>
          <li><Icon name="spark" />AI drafts from your evidence</li>
          <li><Icon name="lock" />Private client portal</li>
        </ul>
      </section>
      <section className="auth-form">
        <form onSubmit={signIn}>
          <div>
            <h2>Sign in</h2>
            <p className="note">Use the email your BIDMAN invite was sent to.</p>
          </div>
          <div>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <label htmlFor="password">Password</label>
              <button type="button" className="linkbtn" onClick={reset}>Forgot password?</button>
            </div>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <div className="err" role="alert">{error}</div>}
          {info && <div className="note" role="status">{info}</div>}
          <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="note" style={{ textAlign: 'center', margin: 0 }}>Invite only. Ask your bid consultant for access.</p>
          <p className="note" style={{ textAlign: 'center', margin: 0 }}><a href="/privacy">Privacy notice</a></p>
        </form>
      </section>
    </div>
  );
}
