import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Raw = { issues?: { severity?: unknown; topic?: unknown; problem?: unknown; fix?: unknown; quotes?: { answer?: unknown; text?: unknown }[] }[] };
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Reads every answer of one tender together and lists conflicting facts between them, or with the buyer's rules. */
export const POST = adminRoute(async (req) => {
  const { tenderId } = (await req.json()) as { tenderId?: string };
  if (!tenderId) return fail('tenderId is required');
  const { tender, clientName } = await loadTender(tenderId);
  const answered = (tender.questions || []).filter((q) => String(q.answer || '').trim());
  if (answered.length < 2) return fail('At least two answers are needed to compare');
  const r = await completeJSON<Raw>(prompts.consistency(tender, clientName), MODEL_DRAFT, 6000, [], 'high');
  const issues = (r.issues || [])
    .map((x) => ({
      severity: str(x.severity) === 'high' ? 'high' : 'medium',
      topic: str(x.topic, 60),
      problem: str(x.problem),
      fix: str(x.fix),
      quotes: (x.quotes || [])
        .map((q) => { const a = answered[Number(q.answer) - 1]; return a ? { questionId: a.id, title: a.title, text: str(q.text, 300) } : null; })
        .filter((q): q is { questionId: string; title: string; text: string } => !!q && !!q.text),
    }))
    .filter((x) => x.problem)
    .slice(0, 15);
  return json({ issues, checked: answered.length });
});
