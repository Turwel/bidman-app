import { adminRoute, fail, json } from '@/lib/api';
import { complete, MODEL_DRAFT, prompts } from '@/lib/ai';
import type { Question } from '@/lib/types';
import { stripMarkers, words } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 300;

export type RewriteMode = 'shorten' | 'fit' | 'persuasive' | 'criteria' | 'proofread' | 'custom';

/** Edits an answer, or a selected part of it, without adding facts. */
export const POST = adminRoute(async (req) => {
  const { question, text, mode, instruction, whole, target } = (await req.json()) as {
    question: Question; text: string; mode: RewriteMode; instruction?: string; whole?: boolean; target?: number;
  };
  if (!question || !text?.trim()) return fail('Select some text or write an answer first');
  const n = words(stripMarkers(text));
  const how: Record<RewriteMode, string> = {
    shorten: `Make it about a third shorter (it has ${n} words). Cut repetition, filler and weak sentences first; keep the points that score.`,
    fit: `Cut it to no more than ${Math.max(20, Number(target) || Math.round(n * 0.8))} words (it has ${n}; source markers do not count). Keep the content that answers the scoring criteria, and cut repetition and generic claims first.`,
    persuasive: 'Make it more persuasive for an evaluator: lead with the benefit to the buyer, use active voice and confident, specific language, and turn general claims into clear commitments, using only facts already in the text. Keep about the same length.',
    criteria: 'Strengthen how it answers the scoring criteria: make sure each point in the criteria is answered clearly, in the order the criteria give, using the buyer\'s own wording where it helps an evaluator find it. Where the text has nothing on a criterion point, add a short placeholder in square brackets saying what is needed. Do not exceed the current length by more than 10 percent.',
    proofread: 'Proofread it: fix spelling, grammar and punctuation, convert to British English, and make sentences clearer. Do not change the meaning, the structure or the length beyond small fixes.',
    custom: String(instruction || '').slice(0, 500),
  };
  if (!how[mode]?.trim()) return fail('Say what to change');
  // Outside "fit", keep whole answers within the word limit.
  const lim = Number(question.limit) || 0;
  const cap = whole && lim && mode !== 'fit' ? ` The answer has a word limit of ${lim}: the result must stay under ${Math.round(lim * 0.95)} words, not counting source markers.` : '';
  const out = await complete(prompts.rewrite(question, text, how[mode] + cap, !!whole), MODEL_DRAFT, 4000, [], 'high');
  return json({ text: out });
});
