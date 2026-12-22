// Server only: asks AI to read one drawing, map or photo, and keeps only what is well formed.
import { completeJSON, MODEL_MEASURE, prompts } from './ai';
import { sameUnit } from './takeoff';
import type { MarkKind, Tender } from './types';

type Pt = [number, number];
export interface PictureReading {
  kind: string;
  note: string;
  ratio: number | null;
  paper: string | null;
  refs: { type: 'bar' | 'dimension' | 'object'; what: string; from: Pt; to: Pt; metres: number }[];
  marks: { kind: MarkKind; label: string; color: string; pts: Pt[]; holes: Pt[][]; note: string; item?: string }[];
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function readPicture(t: Tender, p: { image: string; w: number; h: number; name: string; page: string; focus: string }): Promise<PictureReading> {
  const items = (t.pricing || []).filter((x) => x.scope === 'in').slice(0, 150);
  const r = await completeJSON<Record<string, unknown>>(
    prompts.measure({ w: p.w, h: p.h, name: p.name, page: p.page, focus: p.focus, tender: t.title, scope: str(t.notes, 3000), items }),
    MODEL_MEASURE, 12000,
    [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: p.image } }],
    'medium',
  );
  const point = (v: unknown): Pt | null => {
    if (!Array.isArray(v) || v.length < 2) return null;
    const x = Number(v[0]), y = Number(v[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? [Math.min(p.w, Math.max(0, x)), Math.min(p.h, Math.max(0, y))] : null;
  };
  const points = (v: unknown) => (Array.isArray(v) ? v.map(point).filter((q): q is Pt => !!q).slice(0, 600) : []);
  const list = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]).filter((x) => x && typeof x === 'object') : []);
  const kind = str(r.kind, 20).toLowerCase() || 'none';
  const ratio = Number(r.ratio);
  return {
    kind,
    note: str(r.note, 400),
    ratio: ratio > 0 ? ratio : null,
    paper: str(r.paper, 4) || null,
    refs: list(r.refs).flatMap((x) => {
      const from = point(x.from), to = point(x.to), metres = Number(x.metres), type = str(x.type);
      return from && to && metres > 0 && (type === 'bar' || type === 'dimension' || type === 'object') ? [{ type: type as 'bar', what: str(x.what, 120), from, to, metres }] : [];
    }).slice(0, 30),
    marks: kind === 'none' ? [] : list(r.marks).flatMap((x) => {
      const k = str(x.kind) as MarkKind, pts = points(x.pts);
      const need = k === 'area' ? 3 : k === 'line' ? 2 : k === 'count' ? 1 : Infinity;
      if (pts.length < need) return [];
      const item = items[Number(x.item) - 1];
      return [{
        kind: k, label: str(x.label, 100) || 'Measured', color: str(x.color, 9), pts, note: str(x.note, 300),
        holes: k === 'area' && Array.isArray(x.holes) ? x.holes.map(points).filter((q) => q.length >= 3) : [],
        ...(item && sameUnit(item.unit, k) ? { item: item.id } : {}),
      }];
    }).slice(0, 80),
  };
}
