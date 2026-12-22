import { NextResponse } from 'next/server';
import { adminOrNull } from './auth';
import { supabaseServer } from './supabase/server';
import { BIDDER } from './bidder';
import type { Tender } from './types';
import { allLessons, lessonsFor, type PastLesson } from './lessons';

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

/** Wraps an admin-only route: returns 401 for anyone else and turns errors into JSON. */
export function adminRoute(handler: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    const admin = await adminOrNull();
    if (!admin) return fail('Not allowed', 401);
    try {
      return await handler(req);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Unexpected error';
      console.error(e);
      return fail(msg, 500);
    }
  };
}

/** Active lessons from other tenders that fit this tender, or one of its questions when `about` is given. */
export async function loadLessons(t: Pick<Tender, 'id' | 'buyer'>, about = '', max = 10): Promise<PastLesson[]> {
  const { data } = await supabaseServer().from('tenders').select('id, title, buyer, result, submitted_at, deadline, created_at, lessons, debrief');
  return lessonsFor(t, allLessons((data as Tender[]) || []), about, max);
}

/** clientName is the bidding company named in AI prompts: for now always the library's own company. */
export async function loadTender(id: string): Promise<{ tender: Tender; clientName: string }> {
  const sb = supabaseServer();
  const { data, error } = await sb.from('tenders').select('*').eq('id', id).single();
  if (error || !data) throw new Error('Tender not found');
  return { tender: data as Tender, clientName: BIDDER.name };
}
