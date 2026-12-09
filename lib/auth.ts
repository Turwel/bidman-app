import { redirect } from 'next/navigation';
import { supabaseServer } from './supabase/server';
import type { Profile } from './types';

export async function getProfile(): Promise<Profile | null> {
  const sb = supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from('profiles').select('*').eq('id', user.id).single();
  return (data as Profile) ?? null;
}

/** For admin pages: sends clients to the portal and visitors to the login page. */
export async function requireAdmin(): Promise<Profile> {
  const p = await getProfile();
  if (!p) redirect('/login');
  if (p.role !== 'admin') redirect('/portal');
  return p;
}

/** For API routes: returns the admin profile or null. */
export async function adminOrNull(): Promise<Profile | null> {
  const p = await getProfile();
  return p && p.role === 'admin' ? p : null;
}
