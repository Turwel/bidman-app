import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import { sourceFrom } from '@/lib/fileSource';
import { norm, supported } from '@/lib/quoteCheck';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Raw = Record<string, unknown> & { facts?: unknown };

const str = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim() : '');

export const POST = adminRoute(async (req) => {
  const src = await sourceFrom(await req.json());
  if (!src) return fail('Upload a tender document first');
  const r = await completeJSON<Raw>(prompts.extractDetails(src.text), MODEL_FAST, 2500, src.docs);
  // The text the quotes are checked against: the stored text document, or the pasted text. Null for a PDF sent by link.
  const body = src.docs.length
    ? (src.docs.every((d) => d.source.type === 'text') ? norm(src.docs.map((d) => (d.source as { data: string }).data).join(' ')) : null)
    : norm(src.text);
  const deadlineOk = supported(str(r.deadline), str(r.deadline_quote), body);
  const deadline = deadlineOk ? str(r.deadline) : '';
  const time = deadlineOk ? str(r.deadline_time) : '';
  const clarify = supported(str(r.clarify_by), str(r.clarify_quote), body) ? str(r.clarify_by) : '';
  const value = typeof r.value === 'number' ? r.value : Number(String(r.value ?? '').replace(/[^0-9.]/g, '')) || 0;
  return json({
    source: src.name,
    details: {
      title: str(r.title),
      buyer: str(r.buyer),
      value: value > 0 ? Math.round(value) : 0,
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : '',
      deadline_time: /^\d{2}:\d{2}$/.test(time) ? time : '',
      clarify_by: /^\d{4}-\d{2}-\d{2}$/.test(clarify) ? clarify : '',
      portal: str(r.portal),
      procedure: str(r.procedure),
      weighting: str(r.weighting),
      contract_length: str(r.contract_length),
    },
    facts: Array.isArray(r.facts) ? r.facts.map(str).filter(Boolean).slice(0, 25) : [],
  });
});
