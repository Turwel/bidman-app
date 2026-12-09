import { CRITERIA } from './constants';
import type { Tender } from './types';

type C = { status?: string }[];
type Q = { status?: string; weight?: number | ''; score?: number | '' | null; review?: { score?: number | '' } }[];

export const compliancePct = (c: C = []) => {
  const a = c.filter((x) => x.status !== 'na');
  return a.length ? Math.round((a.filter((x) => x.status === 'ok').length / a.length) * 100) : 0;
};

export const questionsPct = (q: Q = []) =>
  q.length ? Math.round((q.filter((x) => x.status === 'review' || x.status === 'final').length / q.length) * 100) : 0;

export const tasksPct = (k: { done?: boolean }[] = []) =>
  k.length ? Math.round((k.filter((x) => x.done).length / k.length) * 100) : 0;

export const bidScore = (t: Pick<Tender, 'score'>) =>
  CRITERIA.reduce((s, [k]) => s + (Number((t.score || {})[k]) || 0), 0);

/** Weighted predicted quality score from reviewed answers, as a percentage. */
export const predictedQuality = (q: Q = []) => {
  const scored = q
    .map((x) => ({ w: Number(x.weight) || 1, s: x.review ? x.review.score : x.score }))
    .filter((x) => x.s !== undefined && x.s !== null && x.s !== '');
  const w = scored.reduce((s, x) => s + x.w, 0);
  return w ? Math.round((scored.reduce((s, x) => s + (x.w * Number(x.s)) / 10, 0) / w) * 100) : null;
};

export const verdict = (score: number): ['ok' | 'w' | 'x', string] =>
  score >= 22 ? ['ok', 'Strong bid'] : score >= 18 ? ['w', 'Bid with care'] : ['x', 'Likely no-bid'];
