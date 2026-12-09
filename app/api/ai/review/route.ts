import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import type { Question } from '@/lib/types';

export const POST = adminRoute(async (req) => {
  const { question } = (await req.json()) as { question: Question };
  if (!question || !String(question.answer || '').trim()) return fail('There is no answer to score');
  const r = await completeJSON<{ score?: number; strengths?: string[]; gaps?: string[] }>(prompts.review(question));
  return json({
    score: Math.max(0, Math.min(10, Math.round(Number(r.score) || 0))),
    strengths: (r.strengths || []).map(String).slice(0, 3),
    gaps: (r.gaps || []).map(String).slice(0, 3),
  });
});
