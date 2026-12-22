// Quantities from marks drawn on a picture. Points are in the picture's own pixels; a scale turns them into metres.
import type { Mark, MarkKind, Scale, Tender } from './types';

export const UNIT: Record<MarkKind, string> = { line: 'm', area: 'm²', count: 'nr' };
export const KIND_LABEL: Record<MarkKind, string> = { line: 'Length', area: 'Area', count: 'Count' };

type Pt = [number, number];
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Pixels along a line through all points. */
export const pathPx = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);

/** Square pixels inside a closed shape (shoelace formula). */
export const areaPx = (pts: Pt[]) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
};

/** The scale from a reference line of a known length. */
export const scaleFrom = (pts: Pt[], metres: number): Scale | null => {
  const px = pts.length === 2 ? dist(pts[0], pts[1]) : 0;
  return px > 0 && metres > 0 ? { pxPerM: px / metres, pts, metres } : null;
};

/** The quantity of one mark in its unit, times its factor. Null when a length or area has no scale yet. */
export function markQty(m: Mark, s?: Scale | null): number | null {
  const f = m.factor > 0 ? m.factor : 1;
  if (m.kind === 'count') return m.pts.length * f;
  if (!s || !(s.pxPerM > 0)) return null;
  if (m.kind === 'line') return (pathPx(m.pts) / s.pxPerM) * f;
  const cut = (m.holes || []).reduce((sum, h) => sum + areaPx(h), 0);
  return m.pts.length >= 3 ? (Math.max(0, areaPx(m.pts) - cut) / (s.pxPerM * s.pxPerM)) * f : 0;
}

export const round = (n: number, kind: MarkKind) => (kind === 'count' ? Math.round(n * 100) / 100 : Math.round(n * 100) / 100);
export const fmtQty = (n: number | null, kind: MarkKind) => (n == null ? 'set the scale' : `${round(n, kind).toLocaleString('en-GB')} ${UNIT[kind]}`);

/** How far a quantity may be out, in percent: an area carries the scale's margin twice. */
export const qtyMargin = (kind: MarkKind, s?: Scale | null) => (!s?.margin || kind === 'count' ? 0 : kind === 'area' ? s.margin * 2 : s.margin);

/** Whether a pricing unit fits what a mark measures. */
export function sameUnit(unit: string, kind: MarkKind) {
  const u = unit.toLowerCase().replace(/\s/g, '');
  if (kind === 'count') return /^(nr|no\.?|each|ea|item|tree|visit)$/.test(u);
  if (kind === 'line') return /^(m|lm|linm|metre|m\.)$/.test(u);
  return /^(m2|m²|sqm)$/.test(u);
}

/** The quantity measured for a pricing item: the sum of the approved marks linked to it. Unscaled marks are left out and counted. */
export function itemQty(t: Tender, itemId: string): { qty: number; marks: number; unscaled: number; margin: number } | null {
  const tk = t.takeoff || {};
  const ms = (tk.marks || []).filter((m) => m.item === itemId && !m.ai);
  if (!ms.length) return null;
  let qty = 0, unscaled = 0, margin = 0;
  for (const m of ms) {
    const q = markQty(m, tk.scales?.[m.file]);
    if (q == null) unscaled++;
    else { qty += q; margin = Math.max(margin, qtyMargin(m.kind, tk.scales?.[m.file])); }
  }
  return { qty: Math.round(qty * 100) / 100, marks: ms.length, unscaled, margin };
}
