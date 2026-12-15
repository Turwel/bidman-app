import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';
import { rid } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 300;

type Raw = { name?: unknown; owner?: unknown; start?: unknown; end?: unknown };
const iso = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

/** Builds a task plan for one tender, worked back from its deadline. */
export const POST = adminRoute(async (req) => {
  const { tenderId } = (await req.json()) as { tenderId?: string };
  if (!tenderId) return fail('tenderId is required');
  const { tender, clientName } = await loadTender(tenderId);
  if (!tender.deadline) return fail('Set the deadline on the Overview tab first');
  const todayIso = new Date().toISOString().slice(0, 10);
  if (tender.deadline < todayIso) return fail('The deadline has passed');
  const r = await completeJSON<{ tasks?: Raw[]; warning?: string }>(prompts.plan(tender, clientName, todayIso), MODEL_DRAFT, 4000);
  const clamp = (d: string) => (d < todayIso ? todayIso : d > tender.deadline! ? tender.deadline! : d);
  const tasks = (r.tasks || [])
    .map((x) => {
      const start = clamp(iso(x.start) || todayIso);
      const end = clamp(iso(x.end) || start);
      return { id: rid(), name: String(x.name || '').trim(), owner: String(x.owner || '').trim(), start, end: end < start ? start : end, done: false };
    })
    .filter((x) => x.name)
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return json({ tasks, warning: typeof r.warning === 'string' ? r.warning.trim() : '' });
});
