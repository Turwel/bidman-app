import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';
import type { Cover, CoverStatus } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Raw = { items?: { n?: unknown; kind?: unknown; q?: unknown; status?: unknown; note?: unknown }[] };
const str = (v: unknown, max = 300) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const CHUNK = 60;

/**
 * Checks every compliance requirement against the written answers: where each one belongs, and whether that
 * answer meets it. Requirements met by documents or forms are marked as such. Returns one result per requirement id.
 */
export const POST = adminRoute(async (req) => {
  const { tenderId } = (await req.json()) as { tenderId?: string };
  if (!tenderId) return fail('tenderId is required');
  const { tender, clientName } = await loadTender(tenderId);
  const qs = tender.questions || [];
  const reqs = (tender.compliance || []).filter((c) => c.req.trim() && c.status !== 'na');
  if (!qs.length) return fail('Add the tender questions first');
  if (!reqs.length) return fail('Add the compliance requirements first');

  const at = new Date().toISOString();
  const chunks = Array.from({ length: Math.ceil(reqs.length / CHUNK) }, (_, i) => reqs.slice(i * CHUNK, (i + 1) * CHUNK));
  const results = await Promise.all(chunks.map(async (part) => {
    const r = await completeJSON<Raw>(prompts.coverage(tender, clientName, part), MODEL_DRAFT, 12000, [], 'medium');
    const out: (Cover & { id: string })[] = [];
    for (const x of r.items || []) {
      const c = part[Number(x.n) - 1];
      if (!c || out.some((o) => o.id === c.id)) continue;
      // A question chosen by hand always wins over the model's choice.
      const pin = c.cover?.manual ? qs.find((q) => q.id === c.cover!.q) : undefined;
      const kind = pin || str(x.kind) !== 'document' ? 'answer' : 'document';
      const q = pin || (kind === 'answer' ? qs[Number(x.q) - 1] : undefined);
      const sameQ = !pin || qs[Number(x.q) - 1]?.id === pin.id;
      let status: CoverStatus = kind === 'document' ? 'document' : (sameQ && ['covered', 'partial'].includes(str(x.status)) ? str(x.status) : 'missing') as CoverStatus;
      // An answer that is not written yet cannot cover anything; the requirement waits for it.
      if (q && !String(q.answer || '').trim()) status = 'unwritten';
      out.push({ id: c.id, status, q: q?.id || '', note: pin && !sameQ ? 'Linked by hand; check this answer covers it' : str(x.note, 200), at, ...(pin ? { manual: true } : {}) });
    }
    return out;
  }));
  const all = results.flat();
  return json({ results: all, checked: reqs.length, missingFromReply: reqs.length - all.length });
});
