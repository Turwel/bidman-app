import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import { norm, supported } from '@/lib/quoteCheck';

export const runtime = 'nodejs';
export const maxDuration = 60;

const str = (v: unknown, max = 300) => (typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null' ? v.trim().slice(0, max) : '');
const day = (v: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? str(v) : '');

/** Reads the package page pasted from a main contractor's portal. The end date is kept only when its words are on the page. */
export const POST = adminRoute(async (req) => {
  const { text } = (await req.json()) as { text?: string };
  const page = String(text || '').trim();
  if (page.length < 40) return fail('Paste the whole package page from the portal');
  const r = await completeJSON<Record<string, unknown>>(prompts.readPackage(page), MODEL_FAST, 2000);
  const ok = supported(day(r.deadline), str(r.deadline_quote), norm(page));
  const time = str(r.deadline_time);
  return json({
    contractor: str(r.contractor, 120),
    end_client: str(r.end_client, 120),
    number: str(r.number, 40),
    title: str(r.title, 200),
    project: str(r.project, 200),
    type: str(r.type, 40),
    released: day(r.released),
    deadline: ok ? day(r.deadline) : '',
    deadline_time: ok && /^\d{2}:\d{2}$/.test(time) ? time : '',
    fixed_until: str(r.fixed_until, 200),
    instructions: Array.isArray(r.instructions) ? r.instructions.map((x) => str(x, 300)).filter(Boolean).slice(0, 12) : [],
  });
});
