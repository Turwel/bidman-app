// Turns what AI reads on a drawing, map or photo into a checked scale and tidy marks. No AI calls here.
import type { Scale, ScaleRef } from './types';

type Pt = [number, number];
const MAX_EDGE = 2000;
const MAX_TILES = 4600;

/** The size to send: large pictures are reduced and small ones enlarged, so AI places points as finely as it can. */
export function sendSize(w: number, h: number) {
  let k = Math.min(3, (Math.max(w, h) < 1700 ? 1700 : MAX_EDGE) / Math.max(w, h));
  while (Math.ceil((w * k) / 28) * Math.ceil((h * k) / 28) > MAX_TILES) k *= 0.98;
  return { w: Math.round(w * k), h: Math.round(h * k), k };
}

const PAPER: Record<string, number> = { A0: 1189, A1: 841, A2: 594, A3: 420, A4: 297 };

/** What AI found about the scale. Points are already in the picture's own pixels. */
export interface ScaleReading {
  /** A stated ratio, such as 500 for 1:500, and the paper size it is stated for. */
  ratio?: number | null;
  paper?: string | null;
  /** Scale bars, dimensions and things of known size, each with the pixel ends that were measured. */
  refs: { type: 'bar' | 'dimension' | 'object'; what: string; from: Pt; to: Pt; metres: number }[];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Settles one scale from every sign of it and checks them against each other.
 * Order of trust: a stated ratio on a PDF page (its paper size is known), a scale bar or dimension, then things of
 * known real size. `margin` is how far a length may be out, in percent; an area can be out by about twice that.
 */
export function settleScale(r: ScaleReading, w: number, h: number, pageMm?: number | null): Scale | null {
  const all: (ScaleRef & { px: number })[] = [];
  const longPx = Math.max(w, h);
  if (r.ratio && r.ratio >= 5 && r.ratio <= 100000 && pageMm) {
    // A drawing made for A1 but saved as an A3 page is no longer at its stated ratio, so correct for the paper.
    const stated = PAPER[(r.paper || '').toUpperCase()];
    const ratio = stated ? r.ratio * (stated / pageMm) : r.ratio;
    all.push({ type: 'ratio', what: `1:${r.ratio}${r.paper ? ` at ${r.paper}` : ''}`, pxPerM: longPx / ((pageMm / 1000) * ratio), px: longPx, metres: 0 });
  }
  for (const x of r.refs) {
    const px = Math.hypot(x.from[0] - x.to[0], x.from[1] - x.to[1]);
    if (px > 3 && x.metres > 0) all.push({ type: x.type, what: x.what, pxPerM: px / x.metres, px, metres: x.metres });
  }
  if (!all.length) return null;
  const ratio = all.filter((x) => x.type === 'ratio');
  const printed = all.filter((x) => x.type === 'bar' || x.type === 'dimension');
  const objects = all.filter((x) => x.type === 'object');
  const source: Scale['source'] = ratio.length ? 'ratio' : printed.length ? 'printed' : 'objects';
  const base = ratio.length ? ratio : printed.length ? printed : objects;
  const mid = median(base.map((x) => x.pxPerM));
  const near = base.filter((x) => Math.abs(x.pxPerM / mid - 1) <= 0.2);
  const pxPerM = near.length ? median(near.map((x) => x.pxPerM)) : mid;
  const spread = Math.max(0, ...near.map((x) => Math.abs(x.pxPerM / pxPerM - 1) * 100));
  const floor = source === 'ratio' ? 2 : source === 'printed' ? 3 : 6; // tracing alone is out by about 1%
  // One object alone, or objects that do not agree, say little.
  const weak = source === 'objects' && (near.length < 3 || near.length < base.length / 2);
  const margin = Math.round(Math.max(floor, spread, weak ? 20 : 0));
  // The check: a different kind of sign must point to the same scale.
  const others = all.filter((x) => !base.includes(x));
  const other = others.length ? median(others.map((x) => x.pxPerM)) : null;
  const off = other ? Math.round((pxPerM / other - 1) * 100) : 0;
  const clash = Math.abs(off) > 25 ? `Other things on the picture suggest lengths ${Math.abs(off)}% ${off > 0 ? 'longer' : 'shorter'}. Check the scale before pricing.` : '';
  const warn = clash || (weak ? 'Too few things of known size agree. Set the scale by hand if you can.' : '');
  return { pxPerM, pts: [], metres: 0, source, margin, warn, ai: true, refs: all.map(({ px: _px, ...x }) => x) };
}

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};

/**
 * Moves a traced shape onto the drawn line it follows: points are added along each side and each is pulled to the
 * middle of the nearest pixels of the line's colour. A shape with little of that colour beside it is left as traced.
 */
export function snapToLine(img: { data: ArrayLike<number>; width: number; height: number }, pts: Pt[], color: string, closed: boolean): Pt[] {
  const c = rgb(color);
  if (!c || pts.length < 2) return pts;
  const { data, width, height } = img;
  const sat = Math.max(...c) - Math.min(...c);
  if (sat < 70) return pts; // black, white and grey lines are everywhere on a drawing
  const like = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return Math.hypot(data[i] - c[0], data[i + 1] - c[1], data[i + 2] - c[2]) < 95;
  };
  const step = 12, reach = Math.max(8, Math.round(Math.max(width, height) / 110));
  const dense: { p: Pt; corner: boolean; n: Pt }[] = [];
  const last = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < last; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Pt = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
    const k = Math.max(1, Math.round(d / step));
    for (let j = 0; j < k; j++) dense.push({ p: [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k], corner: j === 0, n });
  }
  if (!closed) dense.push({ p: pts[pts.length - 1], corner: true, n: [0, 0] });
  let hits = 0;
  const out = dense.map(({ p, corner, n }): Pt | null => {
    if (corner) {
      // A corner goes to the middle of the line pixels closest to it.
      let best = Infinity, bx = 0, by = 0;
      for (let y = Math.max(0, Math.round(p[1]) - reach); y <= Math.min(height - 1, p[1] + reach); y++)
        for (let x = Math.max(0, Math.round(p[0]) - reach); x <= Math.min(width - 1, p[0] + reach); x++) {
          const d = Math.hypot(x - p[0], y - p[1]);
          if (d < best && d <= reach && like(x, y)) { best = d; bx = x; by = y; }
        }
      if (best === Infinity) return p;
      hits++;
      let sx = 0, sy = 0, m = 0;
      for (let y = Math.max(0, by - 4); y <= Math.min(height - 1, by + 4); y++)
        for (let x = Math.max(0, bx - 4); x <= Math.min(width - 1, bx + 4); x++) if (like(x, y)) { sx += x; sy += y; m++; }
      return [sx / m, sy / m];
    }
    // Along a side, look only straight across it, for the run of line pixels closest to it.
    let run: number[] = [], best: number[] | null = null;
    const near = (r: number[]) => Math.min(...r.map(Math.abs));
    for (let s = -reach; s <= reach + 1; s++) {
      const x = Math.round(p[0] + n[0] * s), y = Math.round(p[1] + n[1] * s);
      if (s <= reach && x >= 0 && y >= 0 && x < width && y < height && like(x, y)) run.push(s);
      else if (run.length) { if (!best || near(run) < near(best)) best = run; run = []; }
    }
    if (!best) return null; // nothing beside this point: the straight side stands
    hits++;
    const s = best.reduce((a, b) => a + b, 0) / best.length;
    return [p[0] + n[0] * s, p[1] + n[1] * s];
  });
  if (hits < dense.length * 0.6) return pts;
  return simplify(out.filter((p): p is Pt => !!p), 1.2);
}

/** Drops points that lie on a straight line between their neighbours (Douglas-Peucker). */
export function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 4) return pts;
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const d = Math.hypot(bx - ax, by - ay);
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const e = d < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / d;
      if (e > far) { far = e; at = i; }
    }
    if (far > tol && at > 0) { keep[at] = true; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
