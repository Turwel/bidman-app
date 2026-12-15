import type { Lesson, Tender } from './types';

export const TOPICS = [
  'Social value',
  'Quality and service delivery',
  'Mobilisation and transition',
  'Health and safety',
  'Environment and sustainability',
  'Staffing, training and TUPE',
  'Contract management and KPIs',
  'Added value and innovation',
  'Evidence and case studies',
  'Price and commercial',
  'Compliance and format',
  'Writing and presentation',
  'Other',
] as const;

/** A lesson with the tender it came from. */
export type PastLesson = Lesson & { tenderId: string; tenderTitle: string; buyer: string; result: string; when: string };

/** Active and retired lessons from every tender, newest first. Free text lessons from older tenders are included as "Other". */
export function allLessons(tenders: Tender[]): PastLesson[] {
  const out: PastLesson[] = [];
  for (const t of tenders) {
    const base = { tenderId: t.id, tenderTitle: t.title, buyer: t.buyer || '', result: t.result || '', when: String(t.submitted_at || t.deadline || t.created_at || '').slice(0, 10) };
    for (const l of t.debrief?.lessons || []) out.push({ ...l, ...base });
    if (!(t.debrief?.lessons || []).length && String(t.lessons || '').trim()) {
      out.push({ id: `${t.id}-notes`, topic: 'Other', kind: 'weakness', text: String(t.lessons).trim().slice(0, 600), question: '', status: 'active', created_on: base.when, ...base });
    }
  }
  return out.sort((a, b) => (b.created_on || b.when).localeCompare(a.created_on || a.when));
}

const words = (s: string) => new Set(String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));

/**
 * Past lessons worth showing for a tender, or for one of its questions: active ones from other tenders.
 * Same buyer first, then lessons whose words overlap the question, then weaknesses before strengths, then newest.
 */
export function lessonsFor(t: Pick<Tender, 'id' | 'buyer'>, all: PastLesson[], about = '', max = 10): PastLesson[] {
  const buyer = String(t.buyer || '').trim().toLowerCase();
  const target = words(about);
  const score = (l: PastLesson) => {
    let s = 0;
    if (buyer && l.buyer.trim().toLowerCase() === buyer) s += 50;
    if (target.size) { let hit = 0; for (const w of words(l.text + ' ' + l.topic + ' ' + l.question)) if (target.has(w)) hit++; s += Math.min(hit, 6) * 8; }
    if (l.kind === 'weakness') s += 5;
    return s;
  };
  return all
    .filter((l) => l.tenderId !== t.id && l.status !== 'retired')
    .map((l) => ({ l, s: score(l) }))
    .filter((x) => !about || x.s >= 16 || x.l.topic === 'Writing and presentation' || x.l.topic === 'Evidence and case studies')
    .sort((a, b) => b.s - a.s || (b.l.created_on || '').localeCompare(a.l.created_on || ''))
    .slice(0, max)
    .map((x) => x.l);
}

/** Lessons as lines for an AI prompt. */
export const lessonLines = (ls: PastLesson[]) =>
  ls.map((l) => `- ${l.kind === 'weakness' ? 'Lost marks' : 'Scored well'} (${l.topic}${l.buyer ? ', ' + l.buyer : ''}): ${l.text}`).join('\n');

/** A score such as "72", "72%" or "36/50" as a percentage. */
export function pct(s?: string | number | null, max?: number | string | null): number | null {
  if (max !== undefined && max !== null && max !== '' && s !== '' && s != null) {
    const v = (Number(s) / Number(max)) * 100;
    return Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
  }
  const m = String(s ?? '').match(/(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?/);
  if (!m) return null;
  const v = m[2] ? (Number(m[1]) / Number(m[2])) * 100 : Number(m[1]);
  return v >= 0 && v <= 100 ? v : null;
}
