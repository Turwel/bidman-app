// Server only: finds requirements that say the same as one already listed, in other words.
import { completeJSON, MODEL_DRAFT, prompts } from './ai';

/** For each covered line in `found`, by index: the line that already covers it. */
export async function coveredBy(have: string[], found: string[]): Promise<Record<number, string>> {
  const r = await completeJSON<{ covered?: { found?: number; by?: string }[] }>(prompts.complianceMatch(have, found), MODEL_DRAFT, 8000, undefined, 'low');
  const out: Record<number, string> = {};
  for (const x of r.covered || []) {
    const i = Number(x.found) - 1;
    const m = /^([HF])(\d+)$/.exec(String(x.by || '').trim());
    if (!m || !found[i]) continue;
    const j = Number(m[2]) - 1;
    // A found line can only be covered by one before it, so two lines never remove each other.
    const by = m[1] === 'H' ? have[j] : j < i ? found[j] : undefined;
    if (by) out[i] = by;
  }
  return out;
}
