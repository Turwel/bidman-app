import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';
import { sourceFrom } from '@/lib/fileSource';
import { TOPICS } from '@/lib/lessons';

export const runtime = 'nodejs';
export const maxDuration = 120;

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);

type Raw = {
  result?: unknown; quality_score?: unknown; price_score?: unknown; winner_quality?: unknown; winner_price?: unknown; summary?: unknown;
  questions?: { n?: unknown; score?: unknown; max?: unknown; comment?: unknown }[];
  lessons?: { topic?: unknown; kind?: unknown; text?: unknown; n?: unknown }[];
};

/** Reads a buyer's debrief (a stored file or pasted text) into scores, per question feedback and lessons. */
export const POST = adminRoute(async (req) => {
  const body = await req.json();
  const { tender } = await loadTender(String(body.tenderId || ''));
  const src = await sourceFrom(body);
  if (!src) return fail('Add the debrief letter or paste its text');
  const r = await completeJSON<Raw>(prompts.debrief(tender, src.text), MODEL_DRAFT, 6000, src.docs);
  const qs = tender.questions || [];
  const qid = (n: unknown) => { const i = Number(n) - 1; return Number.isInteger(i) && qs[i] ? qs[i] : null; };
  const result = str(r.result);
  return json({
    results: [{
      source: src.name,
      result: result === 'won' || result === 'lost' ? result : '',
      quality_score: str(r.quality_score, 40),
      price_score: str(r.price_score, 40),
      winner_quality: str(r.winner_quality, 40),
      winner_price: str(r.winner_price, 40),
      summary: str(r.summary, 1500),
      questions: (r.questions || []).map((x) => ({ id: qid(x.n)?.id || '', score: num(x.score), max: num(x.max), comment: str(x.comment, 1500) })).filter((x) => x.id && (x.score != null || x.comment)),
      lessons: (r.lessons || []).map((x) => ({
        topic: (TOPICS as readonly string[]).includes(str(x.topic)) ? str(x.topic) : 'Other',
        kind: str(x.kind) === 'strength' ? 'strength' : 'weakness',
        text: str(x.text, 400),
        question: qid(x.n)?.title || '',
      })).filter((x) => x.text).slice(0, 12),
    }],
  });
});
