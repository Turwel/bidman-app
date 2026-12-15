import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import { sourceFrom } from '@/lib/fileSource';

export const runtime = 'nodejs';
export const maxDuration = 300;

const GROUPS = ['Documents to return', 'Signatures and declarations', 'Format and limits', 'Portal and deadlines', 'Pricing'];
type Raw = { group?: unknown; item?: unknown; detail?: unknown };
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Reads one stored tender file and lists what the submission must contain and how it must be made. */
export const POST = adminRoute(async (req) => {
  const src = await sourceFrom(await req.json());
  if (!src) return fail('Upload the tender documents first');
  const r = await completeJSON<{ items?: Raw[] }>(prompts.submissionChecklist(src.text), MODEL_FAST, 8000, src.docs);
  const items = (r.items || [])
    .map((x) => ({ group: GROUPS.includes(str(x.group)) ? str(x.group) : 'Documents to return', item: str(x.item).slice(0, 300), detail: str(x.detail).slice(0, 600), source: src.name }))
    .filter((x) => x.item);
  return json({ items });
});
