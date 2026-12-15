import { adminRoute, fail, json } from '@/lib/api';
import { sourceFrom } from '@/lib/fileSource';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';

type Item = { requirement?: string; section?: string; type?: string; evidence?: string };

export const runtime = 'nodejs';
export const maxDuration = 300;

export const POST = adminRoute(async (req) => {
  const src = await sourceFrom(await req.json());
  if (!src) return fail('Paste the tender text or upload a file first');
  const r = await completeJSON<{ items?: Item[] }>(prompts.extractCompliance(src.text), MODEL_FAST, 8000, src.docs);
  const items = (r.items || [])
    .filter((x) => x && x.requirement)
    .map((x) => ({
      requirement: String(x.requirement),
      section: String(x.section || ''),
      type: String(x.type || 'Pass/fail'),
      evidence: String(x.evidence || ''),
    }));
  return json({ items });
});
