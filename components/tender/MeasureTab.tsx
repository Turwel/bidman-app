'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { canPreview, FILE_ACCEPT, isImage, listFiles, previewLinks, uploadFiles, type TenderFile } from '@/lib/tenderFiles';
import { dist, fmtQty, itemQty, KIND_LABEL, markQty, scaleFrom, UNIT } from '@/lib/takeoff';
import type { Mark, MarkKind, Takeoff, Tender } from '@/lib/types';
import { rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { useTender } from './useTender';

type Pt = [number, number];
type Mode = 'scale' | MarkKind | null;
const COLORS = ['#1f7a5a', '#2f6fb3', '#b7791f', '#6b4fa0', '#2b8a9a', '#5f6b7a'];
const HINT: Record<Exclude<Mode, null>, string> = {
  scale: 'Click both ends of something whose length you know, such as a scale bar, a dimension on the drawing or a kerb.',
  line: 'Click along the line. Click the last point again, or press Enter, to finish.',
  area: 'Click round the edge. Click the first point, or press Enter, to close the shape.',
  count: 'Click each item to count it, such as trees or gullies. Press Enter when done.',
};

/**
 * Measures lengths, areas and counts on site photos, drawings and maps. A scale is set per picture from a line of
 * known length. Each measurement can be linked to a pricing item, where it becomes the item's quantity.
 */
export function MeasureTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [files, setFiles] = useState<TenderFile[] | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [fileId, setFileId] = useState('');
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [boxW, setBoxW] = useState(800);
  const [mode, setMode] = useState<Mode>(null);
  const [draft, setDraft] = useState<Pt[]>([]);
  const [hover, setHover] = useState<Pt | null>(null);
  const [metres, setMetres] = useState('');
  const [sel, setSel] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  const load = useCallback(() => {
    listFiles(id).then((f) => {
      const pics = f.filter((x) => isImage(x.name));
      setFiles(pics);
      previewLinks(pics.filter((x) => canPreview(x.name))).then(setLinks);
      setFileId((cur) => cur || pics.find((x) => canPreview(x.name))?.id || '');
    }).catch(() => setFiles([]));
  }, [id]);
  useEffect(load, [load]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [fileId]);

  const tk: Takeoff = t?.takeoff || {};
  const scale = tk.scales?.[fileId] || null;
  const marks = (tk.marks || []).filter((m) => m.file === fileId);
  const px = nat ? (boxW * zoom) / nat.w : 1; // screen pixels per picture pixel
  const r = 5 / px;

  const put = (patch: Partial<Takeoff>, delay = 300) => save({ takeoff: { ...(latest.current?.takeoff || {}), ...patch } }, delay);
  const setMarks = (fn: (all: Mark[]) => Mark[], delay = 300) => put({ marks: fn(latest.current?.takeoff?.marks || []) }, delay);

  function start(m: Mode) {
    setMode(m === mode ? null : m);
    setDraft([]);
    setMetres('');
  }

  function finish(pts = draft) {
    if (!mode || mode === 'scale') return;
    const need = mode === 'area' ? 3 : mode === 'line' ? 2 : 1;
    if (pts.length < need) { setDraft([]); return; }
    const n = (latest.current?.takeoff?.marks || []).filter((m) => m.kind === mode).length + 1;
    const mark: Mark = { id: rid(), file: fileId, kind: mode, pts, label: `${KIND_LABEL[mode]} ${n}`, factor: 1, color: COLORS[(n - 1) % COLORS.length] };
    setMarks((all) => [...all, mark], 100);
    setSel(mark.id);
    setDraft([]);
  }

  function click(e: React.MouseEvent<SVGSVGElement>) {
    if (!mode || !nat || !svg.current) return;
    const b = svg.current.getBoundingClientRect();
    const p: Pt = [((e.clientX - b.left) / b.width) * nat.w, ((e.clientY - b.top) / b.height) * nat.h];
    if (mode === 'scale') {
      const next = draft.length >= 2 ? [p] : [...draft, p];
      setDraft(next);
      return;
    }
    const near = (q?: Pt) => !!q && dist(q, p) < r * 2.5;
    if (mode === 'line' && draft.length >= 2 && near(draft[draft.length - 1])) return finish();
    if (mode === 'area' && draft.length >= 3 && near(draft[0])) return finish();
    setDraft([...draft, p]);
  }

  function saveScale() {
    const s = scaleFrom(draft, Number(metres));
    if (!s) return ws.toast('Enter the real length in metres');
    put({ scales: { ...(latest.current?.takeoff?.scales || {}), [fileId]: s } }, 100);
    setMode(null);
    setDraft([]);
    ws.toast(`Scale set: ${s.metres} m`);
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      if (e.key === 'Escape') { setDraft([]); setMode(null); }
      if (e.key === 'Enter') finish();
      if (e.key === 'Backspace' && draft.length) { e.preventDefault(); setDraft(draft.slice(0, -1)); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  });

  async function upload(list: File[]) {
    setBusy(true);
    const { stored, skipped } = await uploadFiles(id, list.filter((f) => isImage(f.name)));
    if (list.some((f) => !isImage(f.name))) skipped.push('Only pictures are measured here; upload documents on the Overview tab');
    ws.toast(skipped.length ? 'Not uploaded: ' + skipped.join('; ') : `${stored.length} picture${stored.length === 1 ? '' : 's'} saved`);
    setBusy(false);
    load();
    const first = stored.find((f) => canPreview(f.name));
    if (first) { setFileId(first.id); setNat(null); }
  }

  if (!t) return null;
  const file = files?.find((f) => f.id === fileId);
  const items = (t.pricing || []).filter((x) => x.scope !== 'out');
  const photo = !!file && /\.(jpe?g|heic|heif)$/i.test(file.name);
  const all = tk.marks || [];
  const totals = Object.values(all.reduce<Record<string, { label: string; kind: MarkKind; qty: number; unscaled: number }>>((acc, m) => {
    const k = `${m.label.trim().toLowerCase()}|${m.kind}`;
    const q = markQty(m, tk.scales?.[m.file]);
    acc[k] = acc[k] || { label: m.label.trim() || KIND_LABEL[m.kind], kind: m.kind, qty: 0, unscaled: 0 };
    if (q == null) acc[k].unscaled++; else acc[k].qty += q;
    return acc;
  }, {}));

  const poly = (pts: Pt[]) => pts.map((p) => p.join(',')).join(' ');
  const live = hover && draft.length && mode !== 'count' ? [...draft, hover] : draft;

  return (
    <>
      <div className="card mb">
        <div className="row">
          <h2 style={{ margin: 0 }} className="grow">Measure</h2>
          <UploadButton label="Add photos or maps" accept={FILE_ACCEPT} busy={busy} busyLabel="Uploading…" onFiles={upload} />
        </div>
        <p className="note" style={{ margin: '4px 0 0' }}>
          Measure lengths, areas and counts on site photos, drawings and maps. Set the scale on each picture first, from a scale bar or a length you know. {t.kind === 'package' ? 'Link a measurement to a pricing item and it becomes that item\u2019s quantity.' : ''}
          {' '}A PDF drawing can be measured once saved as a picture (PNG or JPG).
        </p>
        {files && !files.length && <p className="note">No pictures yet. Add site photos, drawings or maps.</p>}
        {files && files.length > 0 && (
          <div className="pick-pics mt">
            {files.map((f) => (
              <button key={f.id} className={`pic ${f.id === fileId ? 'on' : ''}`} disabled={!canPreview(f.name)} title={canPreview(f.name) ? f.name : `${f.name}: this format cannot be shown; save it as JPG or PNG to measure`}
                onClick={() => { setFileId(f.id); setNat(null); setDraft([]); setMode(null); setZoom(1); }}>
                {links[f.id] ? <img src={links[f.id]} alt="" /> : <Icon name="map" size={18} />}
                <span>{f.name}</span>
                {tk.scales?.[f.id] && <i title="Scale set">✓</i>}
              </button>
            ))}
          </div>
        )}
      </div>

      {file && links[fileId] && (
        <div className="measure mb">
          <div className="card measure-main">
            <div className="row mb measure-tools">
              <div className="seg" role="toolbar" aria-label="Measuring tools">
                <button className={mode === 'scale' ? 'on' : ''} onClick={() => start('scale')}>{scale ? 'Scale ✓' : 'Set scale'}</button>
                {(['line', 'area', 'count'] as const).map((k) => (
                  <button key={k} className={mode === k ? 'on' : ''} onClick={() => start(k)}>{KIND_LABEL[k]}</button>
                ))}
              </div>
              <span className="grow" />
              <button className="iconbtn" aria-label="Zoom out" onClick={() => setZoom(Math.max(1, zoom / 1.5))} disabled={zoom <= 1}>−</button>
              <span className="note">{Math.round(zoom * 100)}%</span>
              <button className="iconbtn" aria-label="Zoom in" onClick={() => setZoom(Math.min(8, zoom * 1.5))}>+</button>
            </div>
            {mode && <p className="note measure-hint">{HINT[mode]}{draft.length > 0 && mode !== 'scale' && <> <button className="linkbtn" onClick={() => finish()}>Finish</button> · <button className="linkbtn" onClick={() => setDraft([])}>Cancel</button></>}</p>}
            {mode === 'scale' && draft.length === 2 && (
              <div className="row measure-hint">
                <label htmlFor="scale-m" style={{ margin: 0 }}>Real length of that line (m)</label>
                <input id="scale-m" type="number" min={0} step="0.01" value={metres} autoFocus onChange={(e) => setMetres(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveScale()} style={{ width: 110 }} />
                <button className="btn s" onClick={saveScale}>Set scale</button>
              </div>
            )}
            {!scale && mode !== 'scale' && <p className="note measure-hint">No scale on this picture yet: counts work, lengths and areas wait for the scale.</p>}
            {photo && <p className="note measure-hint">On a photo, measurements are only right on the flat surface where you set the scale, square to the camera. Use a drawing or map for areas.</p>}
            <div className="measure-box" ref={box}>
              <div style={{ width: `${zoom * 100}%`, position: 'relative' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={links[fileId]} alt={file.name} style={{ width: '100%', display: 'block' }} onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
                {nat && (
                  <svg ref={svg} className={`measure-svg ${mode ? 'drawing' : ''}`} viewBox={`0 0 ${nat.w} ${nat.h}`} preserveAspectRatio="none"
                    onClick={click} onMouseMove={(e) => {
                      if (!mode || !svg.current) return;
                      const b = svg.current.getBoundingClientRect();
                      setHover([((e.clientX - b.left) / b.width) * nat.w, ((e.clientY - b.top) / b.height) * nat.h]);
                    }} onMouseLeave={() => setHover(null)}>
                    {scale && <polyline points={poly(scale.pts)} className="m-scale" strokeWidth={2 / px} />}
                    {marks.map((m) => {
                      const on = m.id === sel;
                      const w = (on ? 4 : 2.5) / px;
                      return (
                        <g key={m.id} onClick={(e) => { if (!mode) { e.stopPropagation(); setSel(m.id); } }} style={{ cursor: mode ? 'crosshair' : 'pointer' }}>
                          {m.kind === 'line' && <polyline points={poly(m.pts)} fill="none" stroke={m.color} strokeWidth={w} strokeLinejoin="round" />}
                          {m.kind === 'area' && <polygon points={poly(m.pts)} fill={m.color} fillOpacity={on ? 0.35 : 0.22} stroke={m.color} strokeWidth={w} />}
                          {m.kind === 'count' && m.pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={r * 1.4} fill={m.color} stroke="#fff" strokeWidth={1.5 / px} />)}
                          {m.kind !== 'count' && m.pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={r * 0.6} fill={m.color} />)}
                        </g>
                      );
                    })}
                    {live.length > 0 && (
                      <g className="m-draft">
                        {mode === 'area' && live.length > 2 ? <polygon points={poly(live)} fillOpacity={0.15} strokeWidth={2 / px} /> : mode !== 'count' && <polyline points={poly(live)} fill="none" strokeWidth={2 / px} />}
                        {draft.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={mode === 'count' ? r * 1.4 : r} />)}
                      </g>
                    )}
                  </svg>
                )}
              </div>
            </div>
          </div>

          <div className="card measure-side">
            <h3 style={{ marginTop: 0 }}>On this picture</h3>
            {scale && <p className="note">Scale: {scale.metres} m reference line. <button className="linkbtn" onClick={() => start('scale')}>Change</button></p>}
            {!marks.length && <p className="note">Nothing measured yet. Pick a tool above the picture.</p>}
            <ul className="marks">
              {marks.map((m) => {
                const q = markQty(m, scale);
                return (
                  <li key={m.id} className={m.id === sel ? 'on' : ''} onClick={() => setSel(m.id)}>
                    <div className="row">
                      <i className="dot" style={{ background: m.color }} />
                      <input value={m.label} aria-label="Name" onChange={(e) => setMarks((all) => all.map((x) => (x.id === m.id ? { ...x, label: e.target.value } : x)), 600)} />
                      <button className="x" aria-label={`Remove ${m.label}`} onClick={(e) => { e.stopPropagation(); setMarks((all) => all.filter((x) => x.id !== m.id), 100); }}>×</button>
                    </div>
                    <div className="row mark-q">
                      <b>{fmtQty(q, m.kind)}</b>
                      <span className="note">{KIND_LABEL[m.kind].toLowerCase()}{m.kind === 'count' ? '' : `, ${m.pts.length} points`}</span>
                      <span className="grow" />
                      <label className="note" style={{ margin: 0 }} title="Multiplies the figure: 2 for both sides of a hedge, a depth in metres for a volume">×</label>
                      <input type="number" min={0} step="0.01" aria-label="Factor" value={m.factor} style={{ width: 64 }}
                        onChange={(e) => setMarks((all) => all.map((x) => (x.id === m.id ? { ...x, factor: Number(e.target.value) || 1 } : x)), 600)} />
                    </div>
                    {items.length > 0 && (
                      <select aria-label="Pricing item" value={m.item || ''} onChange={(e) => setMarks((all) => all.map((x) => (x.id === m.id ? { ...x, item: e.target.value || undefined } : x)), 100)}>
                        <option value="">Not linked to a pricing item</option>
                        {items.filter((x) => !x.unit || sameUnit(x.unit, m.kind) || x.id === m.item).map((x) => <option key={x.id} value={x.id}>{x.code} {x.desc.slice(0, 70)} ({x.unit})</option>)}
                      </select>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {totals.length > 0 && (
        <div className="card">
          <h2>Totals across all pictures</h2>
          <table>
            <thead><tr><th>Name</th><th>Measured</th><th style={{ textAlign: 'right' }}>Quantity</th></tr></thead>
            <tbody>
              {totals.map((x) => (
                <tr key={x.label + x.kind}>
                  <td>{x.label}</td>
                  <td className="note">{KIND_LABEL[x.kind]}{x.unscaled ? ` · ${x.unscaled} without a scale, left out` : ''}</td>
                  <td style={{ textAlign: 'right' }}><b>{(Math.round(x.qty * 100) / 100).toLocaleString('en-GB')} {UNIT[x.kind]}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          {items.some((x) => itemQty(t, x.id)) && <p className="note">Linked quantities show on the Pricing tab.</p>}
        </div>
      )}
    </>
  );
}

/** Whether a pricing unit fits what a mark measures. */
function sameUnit(unit: string, kind: MarkKind) {
  const u = unit.toLowerCase().replace(/\s/g, '');
  if (kind === 'count') return /^(nr|no\.?|each|ea|item|tree|visit)$/.test(u);
  if (kind === 'line') return /^(m|lm|linm|metre|m\.)$/.test(u);
  return /^(m2|m²|sqm)$/.test(u);
}
