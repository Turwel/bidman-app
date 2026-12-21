import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_DRAFT, prompts } from '@/lib/ai';

export const runtime = 'nodejs';
export const maxDuration = 120;

type In = { risks?: { topic?: string; detail?: string; action?: string }[]; split?: { item?: string; by?: string }[] };
type Group = { members?: unknown[]; topic?: unknown; detail?: unknown; action?: unknown; item?: unknown };
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Groups risks and split lines that say the same thing. Returns groups of member indexes (0-based) with merged wording;
 * the quotes, sources and levels stay with the caller, taken from the members. Anything the model leaves out stays as it was.
 */
export const POST = adminRoute(async (req) => {
  const body = (await req.json()) as In;
  const risks = (body.risks || []).slice(0, 120).map((r) => ({ topic: str(r.topic, 80), detail: str(r.detail, 400), action: str(r.action, 200) }));
  const split = (body.split || []).slice(0, 150).map((s) => ({ item: str(s.item, 200), by: s.by === 'contractor' ? 'contractor' : 'us' }));
  if (!risks.length && !split.length) return fail('Nothing to merge');
  const r = await completeJSON<{ risks?: Group[]; split?: Group[] }>(prompts.commercialMerge(risks, split), MODEL_DRAFT, 12000, [], 'medium');
  // A group without wording, or larger than the prompt allows, is not trusted: its lines stay as they were.
  const groups = (list: Group[] | undefined, size: number, max: number, label: 'topic' | 'item') => {
    const seen = new Set<number>();
    const out: { members: number[]; g: Group }[] = [];
    for (const g of list || []) {
      const m = (g.members || []).map((n) => Number(n) - 1).filter((n) => Number.isInteger(n) && n >= 0 && n < size && !seen.has(n));
      m.forEach((n) => seen.add(n));
      if (!m.length) continue;
      if (m.length > 1 && (m.length > max || !str(g[label], 200))) { m.forEach((n) => seen.delete(n)); continue; }
      out.push({ members: m, g });
    }
    for (let n = 0; n < size; n++) if (!seen.has(n)) out.push({ members: [n], g: {} });
    return out;
  };
  return json({
    risks: groups(r.risks, risks.length, 6, 'topic').map(({ members, g }) => ({ members, topic: str(g.topic, 80), detail: str(g.detail, 400), action: str(g.action, 200) })),
    split: groups(r.split, split.length, 4, 'item').map(({ members, g }) => ({ members, item: str(g.item, 200) })),
  });
});
