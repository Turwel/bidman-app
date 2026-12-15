import { adminRoute, fail, json, loadLessons } from '@/lib/api';
import { lessonLines } from '@/lib/lessons';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import type { Question } from '@/lib/types';

export const POST = adminRoute(async (req) => {
  const { question, tenderId, buyer } = (await req.json()) as { question: Question; tenderId?: string; buyer?: string };
  if (!question || !String(question.answer || '').trim()) return fail('There is no answer to score');
  const past = tenderId
    ? (await loadLessons({ id: tenderId, buyer: buyer || '' }, `${question.title} ${question.criteria}`, 6).catch(() => [])).filter((l) => l.kind === 'weakness')
    : [];
  const r = await completeJSON<{ score?: number; strengths?: string[]; gaps?: string[] }>(prompts.review(question, lessonLines(past)));
  return json({
    score: Math.max(0, Math.min(10, Math.round(Number(r.score) || 0))),
    strengths: (r.strengths || []).map(String).slice(0, 3),
    gaps: (r.gaps || []).map(String).slice(0, 3),
  });
});
