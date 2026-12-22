'use client';
// Opens a stored picture or a PDF page as an image in the browser, and measures it with AI.
import { postJSON } from './aiClient';
import { sendSize, settleScale, snapToLine } from './aiMeasure';
import type { PictureReading } from './readPicture';
import type { Mark, Scale } from './types';

type Pt = [number, number];
/** `pageMm` is the long side of a PDF page on paper, which makes a stated ratio exact. */
export type Picture = { src: string; w: number; h: number; pageMm?: number };

/** Long side of a PDF page in pixels. Marks are stored in these pixels, so never change it. */
const PDF_LONG = 2400;

async function pdfjs() {
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  lib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
  return lib;
}

const docs = new Map<string, Promise<import('pdfjs-dist').PDFDocumentProxy>>();
function pdf(id: string, url: string) {
  let d = docs.get(id);
  if (!d) {
    d = pdfjs().then((lib) => lib.getDocument({ url, isEvalSupported: false }).promise);
    d.catch(() => docs.delete(id));
    docs.set(id, d);
  }
  return d;
}
export const pdfPages = async (id: string, url: string) => (await pdf(id, url)).numPages;

const open = new Map<string, Promise<Picture>>();
/** Loaded once per page visit: the bytes are fetched first, so the canvas stays readable for AI. */
export function openPicture(key: string, fileId: string, url: string, page?: number): Promise<Picture> {
  let p = open.get(key);
  if (!p) {
    p = page ? pdfPicture(fileId, url, page) : imagePicture(url);
    p.catch(() => open.delete(key));
    open.set(key, p);
  }
  return p;
}

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => no(new Error('The picture could not be opened'));
  i.src = src;
});

async function imagePicture(url: string): Promise<Picture> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('The picture could not be downloaded');
  const src = URL.createObjectURL(await r.blob());
  const i = await load(src);
  return { src, w: i.naturalWidth, h: i.naturalHeight };
}

async function pdfPicture(id: string, url: string, n: number): Promise<Picture> {
  const page = await (await pdf(id, url)).getPage(n);
  const one = page.getViewport({ scale: 1 });
  const long = Math.max(one.width, one.height);
  const view = page.getViewport({ scale: PDF_LONG / long });
  const c = document.createElement('canvas');
  c.width = Math.round(view.width);
  c.height = Math.round(view.height);
  await page.render({ canvasContext: c.getContext('2d')!, viewport: view }).promise;
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('The page could not be drawn');
  return { src: URL.createObjectURL(blob), w: c.width, h: c.height, pageMm: (long * page.userUnit * 25.4) / 72 };
}

export type Reading = { kind: string; note: string; scale: Scale | null; marks: Omit<Mark, 'id' | 'file' | 'color'>[] };

/** Sends the picture to AI, settles its scale and pulls each traced shape onto the line it follows. */
export async function readWithAI(tenderId: string, pic: Picture, name: string, page: string, focus: string): Promise<Reading> {
  const size = sendSize(pic.w, pic.h);
  const c = document.createElement('canvas');
  c.width = size.w;
  c.height = size.h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, size.w, size.h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(await load(pic.src), 0, 0, size.w, size.h);
  let image = c.toDataURL('image/jpeg', 0.92).split(',')[1];
  if (image.length > 3_800_000) image = c.toDataURL('image/jpeg', 0.75).split(',')[1];
  const r = await postJSON<PictureReading>('/api/ai/measure', { tenderId, image, w: size.w, h: size.h, name, page, focus });
  const px = g.getImageData(0, 0, size.w, size.h);
  const kx = pic.w / size.w, ky = pic.h / size.h;
  const back = (p: Pt): Pt => [Math.round(p[0] * kx * 10) / 10, Math.round(p[1] * ky * 10) / 10];
  return {
    kind: r.kind,
    note: r.note,
    scale: settleScale({ ratio: r.ratio, paper: r.paper, refs: r.refs.map((x) => ({ ...x, from: back(x.from), to: back(x.to) })) }, pic.w, pic.h, pic.pageMm),
    marks: r.marks.map((m) => ({
      kind: m.kind,
      label: m.label,
      factor: 1,
      ai: true,
      ...(m.note ? { note: m.note } : {}),
      ...(m.item ? { item: m.item } : {}),
      pts: (m.kind === 'count' ? m.pts : snapToLine(px, m.pts, m.color, m.kind === 'area')).map(back),
      ...(m.holes.length ? { holes: m.holes.map((h) => snapToLine(px, h, m.color, true).map(back)) } : {}),
    })),
  };
}
