import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';
import { sourceFrom } from '@/lib/fileSource';
import { norm } from '@/lib/quoteCheck';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Raw = { risks?: Record<string, unknown>[]; split?: Record<string, unknown>[] };
const str = (v: unknown, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Reads one package document for commercial risks and for who provides what. Quotes are checked against text documents. */
export const POST = adminRoute(async (req) => {
  const body = await req.json();
  if (!body.tenderId || !body.fileId) return fail('tenderId and fileId are required');
  const { tender } = await loadTender(String(body.tenderId));
  const src = await sourceFrom(body);
  if (!src) return fail('Upload the package documents first');
  const r = await completeJSON<Raw>(prompts.commercial(tender, src.text), MODEL_DRAFT, 9000, src.docs, 'medium');
  const text = src.docs.every((d) => d.source.type === 'text') ? norm(src.docs.map((d) => (d.source as { data: string }).data).join(' ')) : null;
  const risks = (r.risks || [])
    .map((x) => {
      const quote = str(x.quote, 300);
      const level = ['high', 'medium', 'low'].includes(str(x.level)) ? str(x.level) : 'medium';
      return { level, topic: str(x.topic, 60), detail: str(x.detail), action: str(x.action, 200), quote, source: src.name, checked: !!quote && text !== null && text.includes(norm(quote)) };
    })
    .filter((x) => x.topic && x.detail)
    .slice(0, 15);
  const split = (r.split || [])
    .map((x) => ({ item: str(x.item, 200), by: str(x.by) === 'contractor' ? 'contractor' : 'us', source: src.name }))
    .filter((x) => x.item)
    .slice(0, 20);
  return json({ risks, split });
});
