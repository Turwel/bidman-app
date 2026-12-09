import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

/** Handles links from Supabase emails (invites and password resets). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') || '/';
  if (code) {
    const { error } = await supabaseServer().auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL('/login?error=link', url.origin));
  }
  return NextResponse.redirect(new URL(next.startsWith('/') ? next : '/', url.origin));
}
