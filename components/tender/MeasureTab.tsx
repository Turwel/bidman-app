'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canPreview, FILE_ACCEPT, isImage, isPdf, listFiles, previewLinks, uploadFiles, type TenderFile } from '@/lib/tenderFiles';
import { dist, fmtQty, itemQty, KIND_LABEL, markQty, qtyMargin, sameUnit, scaleFrom, UNIT } from '@/lib/takeoff';
import { openPicture, pdfPages, readWithAI, type Picture } from '@/lib/picture';
import type { Mark, MarkKind, Scale, Takeoff, Tender } from '@/lib/types';
import { rid } from '@/lib/utils';
import { Icon } from '../Icon';
import { UploadButton } from '../UploadButton';
import { useTender } from './useTender';

type Pt = [number, number];
type Mode = 'scale' | MarkKind | null;
/** One thing to measure on: a picture, or one page of a PDF. The key is the file id, with #page for a PDF. */
type Sheet = { key: string; file: TenderFile; page?: number; name: string };

const COLORS = ['#1f7a5a', '#2f6fb3', '#b7791f', '#6b4fa0', '#2b8a9a', '#5f6b7a'];
const MAX_PAGES = 12;
/** PDFs that look like drawings are read with the pictures; any other PDF can be opened by hand. */
const isDrawing = (name: string) => isPdf(name) && /map|plan|drawing|dwg|layout|landscap.*-(dr|ga)-|elevation|section|\bga\b|site.?location/i.test(name) && !/programme|method|management plan|quality plan|spec/i.test(name);
const HINT: Record<Exclude<Mode, null>, string> = {
  scale: 'Click both ends of something whose length you know, such as a scale bar, a dimension on the drawing or a kerb.',
  line: 'Click along the line. Click the last point again, or press Enter, to finish.',
  area: 'Click round the edge. Click the first point, or press Enter, to close the shape.',
  count: 'Click each item to count it, such as trees or gullies. Press Enter when done.',
};
const SOURCE: Record<NonNullable<Scale['source']>, string> = {
  ratio: 'From the ratio stated on the drawing and the PDF page size',
  printed: 'From the scale bar or dimensions on the drawing',
  objects: 'Estimated from things of known size, as no scale is printed',
};

/**
 * Measures lengths, areas and counts on site photos, drawings and maps. AI finds and checks the scale, then traces the
 * marked work; its measurements count only once approved. The same tools are there to correct or add by hand.
 */
export function MeasureTab({ id }: { id: string }) {
  const { t, save, ws } = useTender(id);
  const latest = useRef<Tender | undefined>(t);
  latest.current = t;
  const [files, setFiles] = useState<TenderFile[] | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [pages, setPages] = useState<Record<string, number>>({});
  const [extra, setExtra] = useState<string[]>([]);
  const [key, setKey] = useState('');
  const [pic, setPic] = useState<(Picture & { key: string }) | null>(null);
  const [picError, setPicError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [boxW, setBoxW] = useState(800);
  const [mode, setMode] = useState<Mode>(null);
  const [draft, setDraft] = useState<Pt[]>([]);
  const [hover, setHover] = useState<Pt | null>(null);
  const [drag, setDrag] = useState<{ id: string; i: number; p: Pt } | null>(null);
  const [metres, setMetres] = useState('');
  const [sel, setSel] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState('');
  const [run, setRun] = useState<{ done: number; total: number; keys: string[] } | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const stop = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  const load = useCallback(async () => {
    try {
      const f = (await listFiles(id)).filter((x) => isImage(x.name) || isPdf(x.name));
      setLinks(await previewLinks(f.filter((x) => canPreview(x.name) || isPdf(x.name))));
      setFiles(f);
    } catch { setFiles([]); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const marked = (t?.takeoff?.marks || []).map((m) => m.file).join();
  /** Pictures, PDFs that look like drawings, and any PDF opened by hand or already measured. */
  const shown = useMemo(
    () => (files || []).filter((f) => isImage(f.name) || isDrawing(f.name) || extra.includes(f.id) || marked.includes(f.id)),
    [files, extra, marked],
  );
  useEffect(() => {
    shown.filter((f) => isPdf(f.name) && links[f.id] && !pages[f.id]).forEach((f) => {
      pdfPages(f.id, links[f.id])
        .then((n) => setPages((p) => ({ ...p, [f.id]: n })))
        .catch(() => { setPages((p) => ({ ...p, [f.id]: 1 })); });
    });
  }, [shown, links, pages]);

  const sheets: Sheet[] = shown.flatMap((f): Sheet[] => {
    if (!isPdf(f.name)) return [{ key: f.id, file: f, name: f.name }];
    const n = pages[f.id] || 1;
    return Array.from({ length: Math.min(n, MAX_PAGES) }, (_, i) => ({ key: `${f.id}#${i + 1}`, file: f, page: i + 1, name: n > 1 ? `${f.name}, page ${i + 1}` : f.name }));
  });
  const usable = sheets.filter((s) => links[s.file.id]);
  const sheet = usable.find((s) => s.key === key) || usable[0];
  const cur = sheet?.key || '';
  const link = sheet ? links[sheet.file.id] : '';

  useEffect(() => {
    if (!sheet || !link) return;
    let live = true;
    setPicError('');
    openPicture(sheet.key, sheet.file.id, link, sheet.page)
      .then((p) => live && setPic({ ...p, key: sheet.key }))
      .catch((e: Error) => live && setPicError(e.message));
    return () => { live = false; };
    // The sheet is rebuilt on every render; its key says whether it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, link]);

  const ready = pic && pic.key === cur ? pic : null;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  const tk: Takeoff = t?.takeoff || {};
  const scale = tk.scales?.[cur] || null;
  const all = tk.marks || [];
  const marks = all.filter((m) => m.file === cur).map((m) => (drag?.id === m.id ? { ...m, pts: m.pts.map((p, i) => (i === drag.i ? drag.p : p)) } : m));
  const px = ready ? (boxW * zoom) / ready.w : 1; // screen pixels per picture pixel
  const r = 5 / px;

  // Several pictures can finish close together, so each change builds on the last one, not on the last render.
  const put = (fn: (now: Takeoff) => Partial<Takeoff>, delay = 300) => {
    if (!latest.current) return;
    const takeoff = { ...(latest.current.takeoff || {}), ...fn(latest.current.takeoff || {}) };
    latest.current = { ...latest.current, takeoff };
    save({ takeoff }, delay);
  };
  const setMarks = (fn: (all: Mark[]) => Mark[], delay = 300) => put((now) => ({ marks: fn(now.marks || []) }), delay);
  const edit = (markId: string, patch: Partial<Mark>, delay = 300) => setMarks((xs) => xs.map((x) => (x.id === markId ? { ...x, ...patch } : x)), delay);

  function choose(k: string) {
    setKey(k); setDraft([]); setMode(null); setZoom(1); setSel('');
  }

  /** Reads one sheet with AI. Approved and hand-made measurements stay; earlier unapproved ones are replaced. */
  async function readSheet(s: Sheet) {
    const p = await openPicture(s.key, s.file.id, links[s.file.id], s.page);
    const found = await readWithAI(id, p, s.file.name, s.page ? `${s.page} of ${pages[s.file.id] || 1}` : '', focus.trim());
    put((now) => {
      const old = now.scales?.[s.key];
      const byHand = old && !old.ai ? old : null;
      let next: Scale | null | undefined = found.scale || old;
      if (byHand) {
        // A scale set by hand stays, and AI only checks it.
        const off = found.scale ? Math.round((byHand.pxPerM / found.scale.pxPerM - 1) * 100) : 0;
        const slack = Math.max(15, found.scale?.margin || 0);
        next = { ...byHand, warn: Math.abs(off) > slack ? `By AI's reading, lengths here are ${Math.abs(off)}% ${off > 0 ? 'longer' : 'shorter'} than with your line. Check it.` : '' };
      }
      const kept = (now.marks || []).filter((m) => m.file !== s.key || !m.ai);
      const mid = (pts: Pt[]): Pt => [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
      const same = (a: Omit<Mark, 'id' | 'file' | 'color'>, b: Mark) => {
        if (a.kind !== b.kind || dist(mid(a.pts), mid(b.pts)) > Math.max(p.w, p.h) * 0.03) return false;
        const one: Scale = { pxPerM: 1, pts: [], metres: 1 };
        const qa = markQty({ ...a, id: '', file: '', color: '', factor: 1 }, one) || 0, qb = markQty({ ...b, factor: 1 }, one) || 0;
        return Math.abs(qa - qb) <= Math.max(qa, qb) * 0.2;
      };
      const here = kept.filter((m) => m.file === s.key);
      const fresh = found.marks.filter((m) => !here.some((b) => same(m, b)))
        .map((m, i): Mark => ({ ...m, id: rid(), file: s.key, color: COLORS[(here.length + i) % COLORS.length] }));
      const scales = { ...(now.scales || {}) };
      if (next) scales[s.key] = next;
      return { scales, marks: [...kept, ...fresh], reads: { ...(now.reads || {}), [s.key]: { at: new Date().toISOString(), kind: found.kind, note: found.note } } };
    }, 50);
  }

  /** Reads several sheets, two at a time. One that fails is reported and the rest carry on. */
  async function readAll(list: Sheet[]) {
    if (!list.length) return;
    stop.current = false;
    setMode(null); setDraft([]);
    setFailed({});
    setRun({ done: 0, total: list.length, keys: [] });
    const queue = [...list];
    let bad = 0;
    try {
      await ws.whenSaved(id); // the server reads the pricing items from the saved tender
      const worker = async () => {
        for (let s = queue.shift(); s && !stop.current; s = queue.shift()) {
          const k = s.key;
          setRun((x) => x && { ...x, keys: [...x.keys, k] });
          try { await readSheet(s); }
          catch (e) {
            bad++;
            const msg = (e as Error).message;
            setFailed((f) => ({ ...f, [k]: msg }));
            // No credit or no access fails for every picture alike, so do not try the rest.
            if (/credit balance|api key|not signed in|unauthori/i.test(msg)) stop.current = true;
          }
          setRun((x) => x && { ...x, done: x.done + 1, keys: x.keys.filter((y) => y !== k) });
        }
      };
      await Promise.all([worker(), worker()]);
      const waiting = (latest.current?.takeoff?.marks || []).filter((m) => m.ai).length;
      ws.toast(bad ? `${bad} picture${bad === 1 ? '' : 's'} could not be read` : waiting ? `${waiting} measurement${waiting === 1 ? '' : 's'} to check and approve` : 'Nothing to measure was found');
    } catch (e) {
      ws.toast((e as Error).message);
    }
    setRun(null);
  }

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
    const mark: Mark = { id: rid(), file: cur, kind: mode, pts, label: `${KIND_LABEL[mode]} ${n}`, factor: 1, color: COLORS[(n - 1) % COLORS.length] };
    setMarks((xs) => [...xs, mark], 100);
    setSel(mark.id);
    setDraft([]);
  }

  function at(e: { clientX: number; clientY: number }): Pt | null {
    if (!svg.current || !ready) return null;
    const b = svg.current.getBoundingClientRect();
    return [((e.clientX - b.left) / b.width) * ready.w, ((e.clientY - b.top) / b.height) * ready.h];
  }

  function click(e: React.MouseEvent<SVGSVGElement>) {
    const p = at(e);
    if (!p) return;
    if (!mode) { setSel(''); return; }
    if (mode === 'scale') { setDraft(draft.length >= 2 ? [p] : [...draft, p]); return; }
    const near = (q?: Pt) => !!q && dist(q, p) < r * 2.5;
    if (mode === 'line' && draft.length >= 2 && near(draft[draft.length - 1])) return finish();
    if (mode === 'area' && draft.length >= 3 && near(draft[0])) return finish();
    setDraft([...draft, p]);
  }

  function saveScale() {
    const s = scaleFrom(draft, Number(metres));
    if (!s) return ws.toast('Enter the real length in metres');
    put((now) => ({ scales: { ...(now.scales || {}), [cur]: s } }), 100);
    setMode(null);
    setDraft([]);
    ws.toast(`Scale set: ${s.metres} m`);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select, button')) return;
      if (e.key === 'Escape') { setDraft([]); setMode(null); }
      if (e.key === 'Enter') finish();
      if (e.key === 'Backspace' && draft.length) { e.preventDefault(); setDraft(draft.slice(0, -1)); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  async function upload(list: File[]) {
    setBusy(true);
    const ok = list.filter((f) => isImage(f.name) || isPdf(f.name));
    const { stored, skipped } = await uploadFiles(id, ok);
    if (ok.length < list.length) skipped.push('Only pictures and PDFs are measured here; upload other documents on the Overview tab');
    ws.toast(skipped.length ? 'Not uploaded: ' + skipped.join('; ') : `${stored.length} file${stored.length === 1 ? '' : 's'} saved`);
    setExtra((x) => [...x, ...stored.filter((f) => isPdf(f.name)).map((f) => f.id)]);
    setBusy(false);
    await load();
    const first = stored.find((f) => canPreview(f.name) || isPdf(f.name));
    if (first) choose(isPdf(first.name) ? `${first.id}#1` : first.id);
  }

  if (!t) return null;
  const items = (t.pricing || []).filter((x) => x.scope !== 'out');
  const photo = tk.reads?.[cur]?.kind === 'photo' || (!!sheet && /\.(jpe?g|heic|heif)$/i.test(sheet.name) && !tk.reads?.[cur]);
  const unread = usable.filter((s) => !tk.reads?.[s.key]);
  const waiting = all.filter((m) => m.ai);
  const waitingHere = marks.filter((m) => m.ai);
  const otherPdfs = (files || []).filter((f) => isPdf(f.name) && !shown.includes(f));
  const approve = (ids: string[]) => setMarks((xs) => xs.map((x) => (ids.includes(x.id) ? { ...x, ai: false } : x)), 100);
  const totals = Object.values(all.filter((m) => !m.ai).reduce<Record<string, { label: string; kind: MarkKind; qty: number; unscaled: number; margin: number }>>((acc, m) => {
    const k = `${m.label.trim().toLowerCase()}|${m.kind}`;
    const s = tk.scales?.[m.file];
    const q = markQty(m, s);
    acc[k] = acc[k] || { label: m.label.trim() || KIND_LABEL[m.kind], kind: m.kind, qty: 0, unscaled: 0, margin: 0 };
    if (q == null) acc[k].unscaled++;
    else { acc[k].qty += q; acc[k].margin = Math.max(acc[k].margin, qtyMargin(m.kind, s)); }
    return acc;
  }, {}));

  const poly = (pts: Pt[]) => pts.map((p) => p.join(',')).join(' ');
  const shape = (m: Mark) => [m.pts, ...(m.holes || [])].map((ring) => 'M' + ring.map((p) => p.join(' ')).join('L') + 'Z').join('');
  const live = hover && draft.length && mode !== 'count' ? [...draft, hover] : draft;
  const read = tk.reads?.[cur];

  return (
    <>
      <div className="card mb">
        <div className="row">
          <h2 style={{ margin: 0 }} className="grow">Measure</h2>
          <UploadButton label="Add photos, maps or drawings" accept={FILE_ACCEPT} busy={busy} busyLabel="Uploading…" onFiles={upload} />
        </div>
        <p className="note" style={{ margin: '4px 0 0' }}>
          AI reads each photo, map and drawing: it finds the scale, checks it against other things of known size, and traces the marked work. You check and approve before anything counts.
        </p>
        {files && !sheets.length && <p className="note">No pictures or drawings yet. Add site photos, maps or PDF drawings.</p>}
        {sheets.length > 0 && (
          <>
            <div className="pick-pics mt">
              {sheets.map((s) => {
                const ok = !!links[s.file.id];
                const n = all.filter((m) => m.file === s.key && m.ai).length;
                return (
                  <button key={s.key} className={`pic ${s.key === cur ? 'on' : ''}`} disabled={!ok} title={ok ? s.name : `${s.name}: this format cannot be shown; save it as JPG or PNG to measure`} onClick={() => choose(s.key)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {ok && !s.page ? <img src={links[s.file.id]} alt="" /> : <span className="pic-x"><Icon name={s.page ? 'file' : 'map'} size={20} />{s.page ? `Page ${s.page}` : ''}</span>}
                    <span>{s.name}</span>
                    {run?.keys.includes(s.key) ? <i className="wait" title="AI is reading it">…</i> : failed[s.key] ? <i className="bad" title={failed[s.key]}>!</i> : n ? <i className="wait" title={`${n} to approve`}>{n}</i> : tk.reads?.[s.key] || all.some((m) => m.file === s.key) ? <i title="Read">✓</i> : null}
                  </button>
                );
              })}
            </div>
            <div className="ai mt">
              <label htmlFor="measure-focus">What to measure (optional)</label>
              <input id="measure-focus" value={focus} placeholder="Leave empty to measure everything marked, or say what: grass areas, hedge lengths, trees to fell" onChange={(e) => setFocus(e.target.value)} disabled={!!run} />
              <div className="row" style={{ marginTop: 8 }}>
                {run ? (
                  <>
                    <span className="note" role="status">Reading {Math.min(run.done + 1, run.total)} of {run.total}. Each takes up to a minute; keep this page open.</span>
                    <button className="btn g s" onClick={() => { stop.current = true; }}>Stop after this one</button>
                  </>
                ) : (
                  <>
                    <button className="btn s" onClick={() => readAll(unread.length ? unread : usable)} disabled={!usable.length}>
                      <Icon name="spark" size={15} />{unread.length ? `Measure ${unread.length === usable.length ? 'everything' : `the ${unread.length} unread`} with AI (${unread.length})` : `Measure all again (${usable.length})`}
                    </button>
                    {sheet && usable.length > 1 && <button className="btn g s" onClick={() => readAll([sheet])}>{read ? 'Read this one again' : 'Only this one'}</button>}
                  </>
                )}
                {otherPdfs.length > 0 && !run && (
                  <select aria-label="Open another PDF" value="" style={{ width: 'auto', maxWidth: 260 }} onChange={(e) => { setExtra([...extra, e.target.value]); choose(`${e.target.value}#1`); }}>
                    <option value="">Open another PDF…</option>
                    {otherPdfs.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                )}
              </div>
              {Object.keys(failed).length > 0 && !run && <p className="err" style={{ fontSize: 13, margin: '8px 0 0' }}>{[...new Set(Object.values(failed))].slice(0, 2).join(' ')}</p>}
            </div>
          </>
        )}
      </div>

      {waiting.length > 0 && !run && (
        <div className="datenote ask mb">
          <Icon name="alert" size={15} />
          <span>{waiting.length} AI measurement{waiting.length === 1 ? '' : 's'} on {new Set(waiting.map((m) => m.file)).size} picture{new Set(waiting.map((m) => m.file)).size === 1 ? '' : 's'} wait for your check. They are left out of totals and pricing until approved.</span>
          <button className="btn s" onClick={() => approve(waiting.map((m) => m.id))}>Approve all {waiting.length}</button>
        </div>
      )}

      {sheet && picError && <div className="card mb"><p className="err">{sheet.name}: {picError}</p></div>}
      {sheet && !ready && !picError && <div className="card mb empty">Opening {sheet.name}…</div>}
      {sheet && ready && (
        <div className="measure mb">
          <div className="card measure-main">
            <div className="row mb measure-tools">
              <div className="seg" role="toolbar" aria-label="Measuring tools">
                <button className={mode === 'scale' ? 'on' : ''} onClick={() => start('scale')}>{scale ? 'Correct scale' : 'Set scale'}</button>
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
            {!mode && sel && <p className="note measure-hint">Drag a point of the selected shape to correct it.</p>}
            {photo && <p className="note measure-hint">On a photo taken from the ground, measurements are only right on the flat surface the scale was read from. Use a drawing or map for areas.</p>}
            <div className="measure-box" ref={box}>
              <div style={{ width: `${zoom * 100}%`, position: 'relative' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={ready.src} alt={sheet.name} style={{ width: '100%', display: 'block' }} />
                <svg ref={svg} className={`measure-svg ${mode ? 'drawing' : ''}`} viewBox={`0 0 ${ready.w} ${ready.h}`} preserveAspectRatio="none"
                  onClick={click}
                  onPointerMove={(e) => {
                    const p = at(e);
                    if (!p) return;
                    if (drag) setDrag({ ...drag, p });
                    else if (mode) setHover(p);
                  }}
                  onPointerUp={() => {
                    if (!drag) return;
                    const m = all.find((x) => x.id === drag.id);
                    if (m) edit(m.id, { pts: m.pts.map((p, i) => (i === drag.i ? drag.p : p)) }, 200);
                    setDrag(null);
                  }}
                  onPointerLeave={() => setHover(null)}>
                  {scale && scale.pts.length === 2 && <polyline points={poly(scale.pts)} className="m-scale" strokeWidth={2 / px} />}
                  {marks.map((m) => {
                    const on = m.id === sel;
                    const line = { stroke: m.color, strokeWidth: (on ? 4 : 2.5) / px, strokeLinejoin: 'round' as const, ...(m.ai ? { strokeDasharray: `${8 / px} ${5 / px}` } : {}) };
                    return (
                      <g key={m.id} onClick={(e) => { if (!mode) { e.stopPropagation(); setSel(m.id); } }} style={{ cursor: mode ? 'crosshair' : 'pointer' }}>
                        {m.kind === 'line' && <><polyline points={poly(m.pts)} fill="none" stroke="transparent" strokeWidth={14 / px} /><polyline points={poly(m.pts)} fill="none" {...line} /></>}
                        {m.kind === 'area' && <path d={shape(m)} fillRule="evenodd" fill={m.color} fillOpacity={on ? 0.35 : 0.22} {...line} />}
                        {m.kind === 'count' && m.pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={r * 1.4} fill={m.color} stroke="#fff" strokeWidth={1.5 / px} />)}
                        {on && !mode && m.pts.map((p, i) => (
                          <circle key={'h' + i} cx={p[0]} cy={p[1]} r={r} fill="#fff" stroke={m.color} strokeWidth={2 / px} style={{ cursor: 'grab', touchAction: 'none' }}
                            onPointerDown={(e) => { e.stopPropagation(); setDrag({ id: m.id, i, p }); }} />
                        ))}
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
              </div>
            </div>
          </div>

          <div className="card measure-side">
            <h3 style={{ marginTop: 0 }}>Scale</h3>
            {!scale && <p className="note">{read ? 'AI found nothing here to take a scale from. Use Set scale with a length you know.' : 'Not known yet. Let AI find it, or use Set scale. Counts work without one.'}</p>}
            {scale && (
              <div className="scale-box">
                <div><b>{scale.ai ? `±${scale.margin}% on lengths` : `${scale.metres} m line drawn by you`}</b>{scale.ai && <span className={`pill ${scale.warn || scale.source === 'objects' ? 'w' : 'ok'}`}>{scale.warn ? 'Check' : scale.source === 'objects' ? 'Estimate' : 'Read'}</span>}</div>
                {scale.source && <p className="note">{SOURCE[scale.source]}. Areas can be out by about ±{(scale.margin || 0) * 2}%.</p>}
                {scale.warn && <p className="scale-warn">{scale.warn}</p>}
                {scale.refs && scale.refs.length > 0 && (
                  <details>
                    <summary>What AI measured ({scale.refs.length})</summary>
                    <ul>
                      {scale.refs.map((x, i) => {
                        const off = Math.round((x.pxPerM / scale.pxPerM - 1) * 100);
                        return <li key={i}><span className="grow">{x.what}{x.metres ? `, ${x.metres} m` : ''}</span><span className="note">{off === 0 ? 'agrees' : `${off > 0 ? '+' : ''}${off}%`}</span></li>;
                      })}
                    </ul>
                  </details>
                )}
              </div>
            )}
            <div className="row" style={{ marginTop: 14 }}>
              <h3 style={{ margin: 0 }} className="grow">Measurements</h3>
              {waitingHere.length > 1 && <button className="btn g s" onClick={() => approve(waitingHere.map((m) => m.id))}>Approve these {waitingHere.length}</button>}
            </div>
            {read?.note && <p className="note">{read.note}</p>}
            {!marks.length && <p className="note">{read ? 'AI found nothing marked to measure here.' : 'Nothing measured yet.'} The tools above the picture add one by hand.</p>}
            <ul className="marks">
              {marks.map((m) => {
                const margin = qtyMargin(m.kind, scale);
                return (
                  <li key={m.id} className={`${m.id === sel ? 'on' : ''} ${m.ai ? 'wait' : ''}`} onClick={() => setSel(m.id)}>
                    <div className="row mark-n">
                      <i className="dot" style={{ background: m.color }} />
                      <input value={m.label} aria-label="Name" onChange={(e) => edit(m.id, { label: e.target.value }, 600)} />
                      <button className="x" aria-label={`Remove ${m.label}`} onClick={(e) => { e.stopPropagation(); setMarks((xs) => xs.filter((x) => x.id !== m.id), 100); }}>×</button>
                    </div>
                    <div className="row mark-q">
                      <b>{fmtQty(markQty(m, scale), m.kind)}</b>
                      {margin > 2 && <span className="note">±{margin}%</span>}
                      <span className="grow" />
                      <label className="note" htmlFor={`x-${m.id}`} style={{ margin: 0 }} title="Multiplies the figure: 2 for both sides of a hedge, a depth in metres for a volume">×</label>
                      <input id={`x-${m.id}`} type="number" min={0} step="0.01" defaultValue={m.factor} style={{ width: 64 }} onBlur={(e) => edit(m.id, { factor: Number(e.target.value) || 1 }, 200)} />
                    </div>
                    {m.note && <div className="note">{m.note}</div>}
                    {items.length > 0 && (
                      <select aria-label="Pricing item" value={m.item || ''} onChange={(e) => edit(m.id, { item: e.target.value || undefined }, 100)}>
                        <option value="">Not linked to a pricing item</option>
                        {items.filter((x) => !x.unit || sameUnit(x.unit, m.kind) || x.id === m.item).map((x) => <option key={x.id} value={x.id}>{x.code} {x.desc.slice(0, 70)} ({x.unit})</option>)}
                      </select>
                    )}
                    {m.ai && <button className="btn s" onClick={(e) => { e.stopPropagation(); approve([m.id]); }}><Icon name="check" size={14} />Approve</button>}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {totals.length > 0 && (
        <div className="card">
          <h2>Approved totals across all pictures</h2>
          <table>
            <thead><tr><th>Name</th><th>Measured</th><th style={{ textAlign: 'right' }}>Quantity</th></tr></thead>
            <tbody>
              {totals.map((x) => (
                <tr key={x.label + x.kind}>
                  <td>{x.label}</td>
                  <td className="note">{KIND_LABEL[x.kind]}{x.unscaled ? ` · ${x.unscaled} without a scale, left out` : ''}</td>
                  <td style={{ textAlign: 'right' }}><b>{(Math.round(x.qty * 100) / 100).toLocaleString('en-GB')} {UNIT[x.kind]}</b>{x.margin > 2 && <span className="note"> ±{x.margin}%</span>}</td>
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
