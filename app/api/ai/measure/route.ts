import { adminRoute, fail, json, loadTender } from '@/lib/api';
import { readPicture } from '@/lib/readPicture';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** Reads one picture or drawing page for its scale and the work marked on it. Quantities are worked out in the browser. */
export const POST = adminRoute(async (req) => {
  const b = (await req.json()) as { tenderId?: string; image?: string; w?: number; h?: number; name?: string; page?: string; focus?: string };
  const w = Number(b.w), h = Number(b.h);
  if (!b.tenderId || !b.image || !(w > 0 && w <= 2576) || !(h > 0 && h <= 2576)) return fail('A tender and a picture are required');
  if (b.image.length > 4_000_000) return fail('The picture is too large to send');
  const { tender } = await loadTender(String(b.tenderId));
  return json(await readPicture(tender, { image: b.image, w, h, name: String(b.name || 'picture').slice(0, 200), page: String(b.page || '').slice(0, 200), focus: String(b.focus || '').slice(0, 1000) }));
});
