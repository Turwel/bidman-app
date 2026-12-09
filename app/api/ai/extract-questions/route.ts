import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';

type Q = { title?: string; weight?: number | null; limit?: number | null; criteria?: string };

export const POST = adminRoute(async (req) => {
  const { text } = await req.json();
  if (!text || !String(text).trim()) return fail('Paste the questions first');
  const r = await completeJSON<{ questions?: Q[] }>(prompts.extractQuestions(String(text)), MODEL_FAST, 4000);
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
