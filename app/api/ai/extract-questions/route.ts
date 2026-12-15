import { adminRoute, fail, json } from '@/lib/api';
import { sourceFrom } from '@/lib/fileSource';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';

type Q = { title?: string; weight?: number | null; limit?: number | null; criteria?: string };

export const runtime = 'nodejs';
export const maxDuration = 300;

export const POST = adminRoute(async (req) => {
  const src = await sourceFrom(await req.json());
  if (!src) return fail('Paste the questions or upload a file first');
  const r = await completeJSON<{ questions?: Q[] }>(prompts.extractQuestions(src.text), MODEL_FAST, 6000, src.docs);
  const questions = (r.questions || [])
    .filter((x) => x && x.title)
    .map((x) => ({
      title: String(x.title),
      weight: typeof x.weight === 'number' ? x.weight : '',
      limit: typeof x.limit === 'number' ? x.limit : '',
      criteria: String(x.criteria || ''),
    }));
  return json({ questions });
});
