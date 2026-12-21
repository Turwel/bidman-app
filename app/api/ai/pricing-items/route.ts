import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';
import { fileSheets } from '@/lib/fileSource';
import { formItems, type FormItem } from '@/lib/pricingForm';
import { supabaseServer } from '@/lib/supabase/server';
import type { PriceScope } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Raw = { items?: { n?: unknown; scope?: unknown; reason?: unknown }[] };
const CHUNK = 120;

/**
 * Reads the Excel pricing forms of a package: every item with its section, code and unit, without AI.
 * Then AI sorts the items into this package's scope (in, out, check). Rates are never set here.
 */
export const POST = adminRoute(async (req) => {
  const { tenderId } = (await req.json()) as { tenderId?: string };
  if (!tenderId) return fail('tenderId is required');
  const { tender } = await loadTender(tenderId);
  const { data: files } = await supabaseServer().from('tender_files').select('id, name').eq('tender_id', tenderId).ilike('name', '%.xlsx');
  if (!files?.length) return fail('Upload the pricing forms (Excel) on the Overview tab first');

  const found: (FormItem & { file: string })[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    try {
      const { name, sheets } = await fileSheets(tenderId, f.id);
      const items = formItems(sheets);
      if (!items.length) skipped.push(`${name}: no priced items found`);
      found.push(...items.map((x) => ({ ...x, file: name })));
    } catch (e) {
      skipped.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  if (!found.length) return fail('No priced items found in the Excel files. ' + skipped.join('; '));

  const chunks = Array.from({ length: Math.ceil(found.length / CHUNK) }, (_, i) => found.slice(i * CHUNK, (i + 1) * CHUNK));
  const sorted = await Promise.all(chunks.map(async (part) => {
    const r = await completeJSON<Raw>(prompts.pricingScope(tender, part), MODEL_DRAFT, 12000, [], 'medium').catch(() => ({ items: [] }) as Raw);
    const by = new Map((r.items || []).map((x) => [Number(x.n), x]));
    return part.map((x, i) => {
      const a = by.get(i + 1);
      const s = String(a?.scope || '');
      const scope: PriceScope = s === 'in' || s === 'out' ? s : 'check';
      return { ...x, scope, reason: typeof a?.reason === 'string' ? a.reason.slice(0, 120) : a ? '' : 'Not sorted, decide by hand' };
    });
  }));
  return json({ items: sorted.flat(), skipped });
});
