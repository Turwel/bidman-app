import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, MODEL_FAST, prompts } from '@/lib/ai';
import { sourceFrom } from '@/lib/fileSource';

export const runtime = 'nodejs';
export const maxDuration = 300;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const isoDate = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : '');

/**
 * Reads one stored tender file.
 * mode "suggest": lists questions worth raising with the buyer.
 * mode "import": reads the buyer's published clarification log into question and answer pairs.
 */
export const POST = adminRoute(async (req) => {
  const body = await req.json();
  const src = await sourceFrom(body);
  if (!src) return fail('Upload the tender documents first');
  if (body.mode === 'import') {
    const r = await completeJSON<{ items?: { ref?: unknown; question?: unknown; answer?: unknown; date?: unknown }[] }>(prompts.importClarifications(src.text), MODEL_FAST, 8000, src.docs);
    const items = (r.items || [])
      .map((x) => ({ ref: str(x.ref).slice(0, 40), question: str(x.question).slice(0, 2000), answer: str(x.answer).slice(0, 4000), answered_on: isoDate(x.date), source: src.name }))
      .filter((x) => x.question);
    return json({ items });
  }
  const { tender } = await loadTender(String(body.tenderId || ''));
  const r = await completeJSON<{ items?: { question?: unknown; why?: unknown; ref?: unknown }[] }>(prompts.suggestClarifications(tender, src.text), MODEL_DRAFT, 4000, src.docs);
  const items = (r.items || [])
    .map((x) => ({ question: str(x.question).slice(0, 1000), why: str(x.why).slice(0, 200), ref: str(x.ref).slice(0, 60), source: src.name }))
    .filter((x) => x.question);
  return json({ items });
});
