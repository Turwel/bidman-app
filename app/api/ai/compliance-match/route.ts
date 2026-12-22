import { adminRoute, json } from '@/lib/api';
import { coveredBy } from '@/lib/complianceMatch';

export const runtime = 'nodejs';
export const maxDuration = 300;

const lines = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x || '').replace(/\s+/g, ' ').slice(0, 400)).slice(0, 400) : []);

/** Tells which newly found requirements are already in the matrix in other words. */
export const POST = adminRoute(async (req) => {
  const b = (await req.json()) as { have?: unknown; found?: unknown };
  const found = lines(b.found);
  return json({ covered: found.length ? await coveredBy(lines(b.have), found) : {} });
});
