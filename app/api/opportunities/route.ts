import { adminRoute, fail, json } from '@/lib/api';
import { supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Groundlark's latest open tenders, uploaded by its daily refresh. Admin only. */
export const GET = adminRoute(async () => {
  const { data, error } = await supabaseServer().storage.from('groundlark').download('opportunities.json');
  if (error || !data) return fail('No Groundlark data yet. It arrives with the next daily refresh.', 404);
  const body = JSON.parse(await data.text());
  return json({ asof: body.asof || null, items: Array.isArray(body.items) ? body.items : [] });
});
