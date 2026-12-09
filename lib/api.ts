import { NextResponse } from 'next/server';
import { adminOrNull } from './auth';
import { supabaseServer } from './supabase/server';
import type { Tender } from './types';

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

/** Reads {text} or {pdf} from an extraction request. For a PDF the prompt points at the attached file. */
export function sourceFrom(body: { text?: string; pdf?: { name?: string; data?: string } }): { text: string; pdf?: { name: string; data: string } } | null {
  if (body.pdf?.data) {
    if (body.pdf.data.length > 4_400_000) throw new Error('That PDF is too large. Split it or paste the text.');
    const name = String(body.pdf.name || 'tender.pdf').slice(0, 200);
    return { text: `(The tender document "${name}" is attached above. Read all of it, tables included.)`, pdf: { name, data: body.pdf.data } };
  }
  const text = String(body.text || '');
  return text.trim() ? { text } : null;
}

export async function loadTender(id: string): Promise<{ tender: Tender; clientName: string }> {
  const sb = supabaseServer();
  const { data, error } = await sb.from('tenders').select('*, clients(name)').eq('id', id).single();
  if (error || !data) throw new Error('Tender not found');
  const { clients, ...tender } = data as Tender & { clients: { name: string } | null };
  return { tender: tender as Tender, clientName: clients?.name || '' };
}
