import type { Client, Tender } from './types';

/** Sectors as Groundlark classifies notices. */
export const SECTORS = ['Landscaping & grounds', 'Construction & civils', 'M&E / building services', 'Consultancy & design', 'Infrastructure & highways'];

/** An open tender from Groundlark (public notice fields). */
export interface Opportunity {
  id: string;
  src: string;
  title: string;
  desc: string;
  who: string;
  place: string;
  pc: string;
  val: number | null;
  date: string | null;
  pub: string;
  seen: string;
  sec: string[];
  url: string;
}

export interface Match { o: Opportunity; score: number; reasons: string[]; misses: string[] }

const list = (s?: string) => String(s || '').split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean);
const has = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text);

/** Is the profile filled in enough to match on? */
export const hasProfile = (c: Client) => !!((c.sectors || []).length || list(c.keywords).length);

/** A postcode area such as "MK" or a district such as "MK9" matches the notice postcode; anything else matches the place or buyer. */
function inRegion(o: Opportunity, region: string) {
  const pc = String(o.pc || '').toUpperCase().replace(/\s+/g, '');
  if (/^[A-Z]{1,2}\d{0,2}[A-Z]?$/i.test(region) && pc) {
    const r = region.toUpperCase();
    return pc.startsWith(r) && (/\d$/.test(r) || /\d/.test(pc.charAt(r.length)));
  }
  return has(`${o.place} ${o.who}`, region);
}

/**
 * Scores a notice for a client from 0 to 100, with the reasons.
 * Sector and keywords decide relevance; area and value range narrow it; excluded words rule it out.
 */
export function scoreFor(c: Client, o: Opportunity): Match {
  const reasons: string[] = [];
  const misses: string[] = [];
  const text = `${o.title} ${o.desc}`;
  for (const w of list(c.exclude)) if (has(o.title, w)) return { o, score: 0, reasons, misses: [`Excluded word: ${w}`] };

  let score = 0;
  const sectors = c.sectors || [];
  const secHit = sectors.filter((s) => (o.sec || []).includes(s));
  if (secHit.length) { score += 40; reasons.push(secHit.join(', ')); }
  else if (sectors.length) misses.push('Other sector');

  const kw = list(c.keywords);
  const inTitle = kw.filter((w) => has(o.title, w));
  const inDesc = kw.filter((w) => !inTitle.includes(w) && has(text, w));
  if (inTitle.length || inDesc.length) {
    score += Math.min(40, inTitle.length * 25 + inDesc.length * 10);
    reasons.push('Mentions ' + [...inTitle, ...inDesc].slice(0, 4).join(', '));
  }
  if (!secHit.length && !inTitle.length && !inDesc.length) return { o, score: 0, reasons, misses };

  const regions = list(c.regions);
  if (regions.length) {
    const hit = regions.find((r) => inRegion(o, r));
    if (hit) { score += 20; reasons.push('In ' + hit); } else { score -= 45; misses.push('Outside your areas'); }
  } else score += 10;

  const v = Number(o.val) || 0;
  const min = Number(c.min_value) || 0;
  const max = Number(c.max_value) || 0;
  if (v && ((min && v < min) || (max && v > max))) { score -= 35; misses.push('Outside the value range'); }
  else if (v && (min || max)) { score += 10; reasons.push('Value in range'); }

  return { o, score: Math.max(0, Math.min(100, score)), reasons, misses };
}

/** Matches worth showing for a client, best first. Leaves out set-aside notices and ones already in the pipeline. */
export function matchesFor(c: Client, items: Opportunity[], tenders: Tender[], min = 50): Match[] {
  const dismissed = new Set(c.dismissed || []);
  // The same notice is often published on both Find a Tender and Contracts Finder: keep one.
  const seen = new Set<string>();
  const unique = items.filter((o) => {
    const k = `${o.title} ${o.who}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return unique
    .filter((o) => !closed(o) && !dismissed.has(o.id) && !inPipeline(o, tenders))
    .map((o) => scoreFor(c, o))
    .filter((m) => m.score >= min)
    .sort((a, b) => b.score - a.score || (a.o.date || '9').localeCompare(b.o.date || '9'));
}

/** The deadline has passed. A date without a time counts as open until the end of that day. */
export const closed = (o: Opportunity) => {
  if (!o.date) return false;
  const t = Date.parse(/T/.test(o.date) ? o.date : o.date + 'T23:59:59');
  return !Number.isNaN(t) && t < Date.now();
};

export const inPipeline = (o: Opportunity, tenders: Tender[]) =>
  tenders.some((t) => (o.url && t.portal === o.url) || (o.id && (t.notes || '').includes(o.id)));

/** Link to BIDMAN's import page, the same fields Groundlark sends, plus the client. */
export function importLink(o: Opportunity, clientId: string) {
  const p = new URLSearchParams({ title: o.title || '', buyer: o.who || '', src: o.src || '', ref: o.id || '', url: o.url || '', client: clientId });
  if (o.val) p.set('value', String(Math.round(o.val)));
  if (o.place) p.set('place', [o.place, o.pc].filter(Boolean).join(', '));
  if (o.date) {
    const m = String(o.date).match(/^(\d{4}-\d\d-\d\d)(T.*)?$/);
    if (m && !m[2]) p.set('deadline', m[1]);
    else if (m) {
      const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(o.date));
      const g = (t: string) => f.find((x) => x.type === t)?.value || '';
      p.set('deadline', `${g('year')}-${g('month')}-${g('day')}`);
      p.set('time', `${g('hour')}:${g('minute')}`);
    }
  }
  if (o.desc) p.set('desc', o.desc.length > 1500 ? o.desc.slice(0, 1500) + '…' : o.desc);
  return '/import?' + p.toString();
}
