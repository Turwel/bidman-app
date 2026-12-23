import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import { supabaseServer } from '@/lib/supabase/server';
import type { LibraryItem, Question } from '@/lib/types';
import { fitsDepartments } from '@/lib/departments';
import { isApproved } from '@/lib/upkeep';

export const runtime = 'nodejs';

/** Ranks library items as evidence for one question. Returns ids with a 0 to 100 score. */
export const POST = adminRoute(async (req) => {
  const { question, departments } = (await req.json()) as { question: Question; departments?: string[] };
  if (!question || !String(question.title || '').trim()) return fail('Add the question text first');
  const { data } = await supabaseServer().from('library_items').select('*').order('updated_at', { ascending: false }).limit(500);
  // Another department's teams, kit and contracts would be the wrong evidence.
  // Drafts still need checking and archived items are out of date: only approved items are evidence.
  const items = ((data as LibraryItem[]) || []).filter((x) => isApproved(x) && fitsDepartments(x.departments, departments));
  if (!items.length) return json({ matches: [] });
  const r = await completeJSON<{ matches?: { n?: number; score?: number; reason?: string }[] }>(prompts.matchLibrary(question, items), MODEL_FAST, 1500);
  const seen = new Set<string>();
  const matches = (r.matches || [])
    .map((m) => ({ item: items[Number(m.n) - 1], score: Math.max(0, Math.min(100, Math.round(Number(m.score) || 0))), reason: String(m.reason || '') }))
    .filter((m) => m.item && !seen.has(m.item.id) && seen.add(m.item.id))
    .slice(0, 5)
    .map((m) => ({ id: m.item.id, score: m.score, reason: m.reason }));
  return json({ matches });
});
