'use client';
import { postJSON } from './aiClient';
import { supabaseBrowser } from './supabase/client';

export const BUCKET = 'tender-files';
export const MAX_MB = 30;
/** Documents AI can read. */
export const ACCEPT = '.pdf,.docx,.xlsx,.txt,.csv,.md';
/** Site photos and maps are kept with the tender documents, but AI does not read them. */
export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'tif', 'tiff'];
export const FILE_ACCEPT = ACCEPT + ',' + IMAGE_EXT.map((e) => '.' + e).join(',');
/** Formats a browser can show as a picture; HEIC and TIFF are kept but only downloaded. */
const SHOWN = ['jpg', 'jpeg', 'png', 'webp', 'gif'];

export type TenderFile = { id: string; tender_id: string; name: string; path: string; size: number; mime: string; created_at: string };

const MISSING = 'File storage needs the 0003_tender_files migration. Run it in the Supabase SQL Editor.';
const friendly = (msg: string) => (/tender_files|does not exist|schema cache|bucket not found/i.test(msg) ? MISSING : msg);
const ext = (name: string) => name.toLowerCase().split('.').pop() || '';
export const isImage = (name: string) => IMAGE_EXT.includes(ext(name));
export const isPdf = (name: string) => ext(name) === 'pdf';
export const canPreview = (name: string) => SHOWN.includes(ext(name));
const safe = (name: string) => name.replace(/[^\w.\- ]+/g, '_').replace(/\s+/g, '_').slice(-120);

export const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Lower case words only, for spotting the same question or requirement twice. */
export const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The same for the same document, even when it was uploaded again or downloaded as "name (1).pdf". */
export const docKey = (f: { name: string; size: number }) => `${f.size}|${norm(f.name.replace(/\s*\(\d+\)(?=\.[^.]+$)/, ''))}`;

/** The documents that these requirements or questions were read from. */
export const readKeys = (rows?: { src?: string }[]) => new Set((rows || []).map((x) => x.src).filter((x): x is string => !!x));

export async function listFiles(tenderId: string): Promise<TenderFile[]> {
  const { data, error } = await supabaseBrowser().from('tender_files').select('*').eq('tender_id', tenderId).order('created_at', { ascending: false });
  if (error) throw new Error(friendly(error.message));
  return (data as TenderFile[]) || [];
}

/**
 * Uploads straight from the browser to private storage, so large files skip the app server.
 * A file the tender already has is not stored again: the one there is used, and its name is listed in `same`.
 */
export async function uploadFiles(tenderId: string, files: File[]): Promise<{ stored: TenderFile[]; skipped: string[]; same: string[] }> {
  const sb = supabaseBrowser();
  const stored: TenderFile[] = [];
  const skipped: string[] = [];
  const same: string[] = [];
  const have = new Map((await listFiles(tenderId).catch(() => [])).map((f) => [docKey(f), f]));
  for (const f of files) {
    const there = have.get(docKey(f));
    if (there) { same.push(f.name); if (!stored.includes(there)) stored.push(there); continue; }
    if (!FILE_ACCEPT.split(',').includes('.' + ext(f.name))) { skipped.push(`${f.name}: use PDF, Word (.docx), Excel (.xlsx), text or image files (JPG, PNG, HEIC, TIFF)`); continue; }
    if (f.size > MAX_MB * 1024 * 1024) { skipped.push(`${f.name}: larger than ${MAX_MB} MB, split it first`); continue; }
    const path = `${tenderId}/${Date.now()}-${safe(f.name)}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (up.error) { skipped.push(`${f.name}: ${friendly(up.error.message)}`); continue; }
    const { data, error } = await sb.from('tender_files').insert({ tender_id: tenderId, name: f.name, path, size: f.size, mime: f.type || '' }).select('*').single();
    if (error) { await sb.storage.from(BUCKET).remove([path]); skipped.push(`${f.name}: ${friendly(error.message)}`); continue; }
    stored.push(data as TenderFile);
    have.set(docKey(f), data as TenderFile);
  }
  return { stored, skipped, same };
}

export async function deleteFile(f: TenderFile): Promise<void> {
  const sb = supabaseBrowser();
  const { error } = await sb.storage.from(BUCKET).remove([f.path]);
  if (error) throw new Error(friendly(error.message));
  const r = await sb.from('tender_files').delete().eq('id', f.id);
  if (r.error) throw new Error(friendly(r.error.message));
}

export type LibraryFile = { id: string; name: string; path: string; size: number; mime: string; created_at: string };
const MISSING_LIB = 'Library documents need the 0004_library_files migration. Run it in the Supabase SQL Editor.';

export async function listLibraryFiles(): Promise<LibraryFile[]> {
  const { data, error } = await supabaseBrowser().from('library_files').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(/library_files|schema cache|does not exist/i.test(error.message) ? MISSING_LIB : friendly(error.message));
  return (data as LibraryFile[]) || [];
}

/** Uploads company documents for the library, kept under library/ in the private bucket. */
export async function uploadLibraryFiles(files: File[]): Promise<{ stored: LibraryFile[]; skipped: string[] }> {
  const sb = supabaseBrowser();
  const stored: LibraryFile[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    if (!ACCEPT.split(',').includes('.' + ext(f.name))) { skipped.push(`${f.name}: use PDF, Word (.docx), Excel (.xlsx) or text files`); continue; }
    if (f.size > MAX_MB * 1024 * 1024) { skipped.push(`${f.name}: larger than ${MAX_MB} MB, split it first`); continue; }
    const path = `library/${Date.now()}-${safe(f.name)}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false });
    if (up.error) { skipped.push(`${f.name}: ${friendly(up.error.message)}`); continue; }
    const { data, error } = await sb.from('library_files').insert({ name: f.name, path, size: f.size, mime: f.type || '' }).select('*').single();
    if (error) { await sb.storage.from(BUCKET).remove([path]); skipped.push(`${f.name}: ${/library_files|schema cache/i.test(error.message) ? MISSING_LIB : error.message}`); continue; }
    stored.push(data as LibraryFile);
  }
  return { stored, skipped };
}

export async function deleteLibraryFile(f: LibraryFile): Promise<void> {
  const sb = supabaseBrowser();
  const { error } = await sb.storage.from(BUCKET).remove([f.path]);
  if (error) throw new Error(friendly(error.message));
  const r = await sb.from('library_files').delete().eq('id', f.id);
  if (r.error) throw new Error(r.error.message);
}

/** Removes every stored file of a tender. Called before the tender itself is deleted. */
export async function deleteAllFiles(tenderId: string): Promise<void> {
  const sb = supabaseBrowser();
  const { data } = await sb.from('tender_files').select('path').eq('tender_id', tenderId);
  const paths = ((data as { path: string }[]) || []).map((x) => x.path);
  // Files the client sent through portal requests.
  const reqs = await sb.from('client_requests').select('files').eq('tender_id', tenderId);
  for (const r of (reqs.data as { files: { path: string }[] }[]) || []) for (const f of r.files || []) if (!paths.includes(f.path)) paths.push(f.path);
  if (paths.length) await sb.storage.from(BUCKET).remove(paths);
}

/** A download link that works for five minutes. */
/** Short-lived links to show pictures in the page, in one request. */
export async function previewLinks(files: { id: string; path: string }[]): Promise<Record<string, string>> {
  if (!files.length) return {};
  const { data, error } = await supabaseBrowser().storage.from(BUCKET).createSignedUrls(files.map((f) => f.path), 3600);
  if (error || !data) return {};
  return Object.fromEntries(files.map((f, i) => [f.id, data[i]?.signedUrl || '']).filter(([, u]) => u));
}

export async function fileLink(f: { path: string; name: string }): Promise<string> {
  const { data, error } = await supabaseBrowser().storage.from(BUCKET).createSignedUrl(f.path, 300, { download: f.name });
  if (error || !data) throw new Error(friendly(error?.message || 'No link'));
  return data.signedUrl;
}

/** Asks an AI route to read each stored file in turn and gathers the arrays found under `key`. `from` gives each result's docKey. */
export async function readStored<T>(url: string, key: string, files: TenderFile[], extra: Record<string, unknown> = {}): Promise<{ results: T[]; skipped: string[]; from: string[] }> {
  const results: T[] = [];
  const skipped: string[] = [];
  const from: string[] = [];
  for (const f of files.filter((x) => !isImage(x.name))) {
    try {
      const r = await postJSON<Record<string, T[]>>(url, { ...extra, tenderId: f.tender_id, fileId: f.id });
      results.push(...(r[key] || []));
      from.push(...(r[key] || []).map(() => docKey(f)));
    } catch (e) {
      skipped.push(`${f.name}: ${(e as Error).message}`);
    }
  }
  return { results, skipped, from };
}

/** Stores the chosen files, then has the AI read them, leaving out documents in `done` (see readKeys). */
export async function uploadAndRead<T>(url: string, key: string, tenderId: string, files: File[], extra: Record<string, unknown> = {}, done: Set<string> = new Set()) {
  const up = await uploadFiles(tenderId, files);
  const again = up.stored.filter((f) => done.has(docKey(f)));
  const r = await readStored<T>(url, key, up.stored.filter((f) => !again.includes(f)), extra);
  return { results: r.results, from: r.from, skipped: [...up.skipped, ...again.map((f) => `${f.name}: already read, so not read again`), ...r.skipped], stored: up.stored };
}

const STOP = new Set('the and of at a an to for with in on by be must least all each any per from or as is are will our your their this that quality answer answers score scored word words limit question'.split(' '));
const parts = (s: string) => {
  const toks = String(s || '').toLowerCase().replace(/[£$€,]/g, '').split(/[^a-z0-9.%]+/).map((w) => w.replace(/^\.+|\.+$/g, '')).filter(Boolean);
  // Percentages are left out of the figures: a weighting is often given in one line and not the other.
  return { nums: new Set(toks.filter((w) => /\d/.test(w) && !w.endsWith('%'))), words: new Set(toks.filter((w) => !/\d/.test(w) && w.length > 2 && !STOP.has(w))) };
};
const within = (a: Set<string>, b: Set<string>) => { for (const x of a) if (!b.has(x)) return false; return true; };

/**
 * True when two lines say the same thing in different words, such as "Signed Form of Tender" and
 * "Signed Form of Tender (Appendix A)". Lines with different figures, such as £5 million and £10 million, never match.
 */
export function similar(a: string, b: string): boolean {
  if (norm(a) === norm(b)) return true;
  const x = parts(a), y = parts(b);
  const [small, big] = x.nums.size <= y.nums.size ? [x, y] : [y, x];
  if (!within(small.nums, big.nums)) return false;
  const n = Math.min(x.words.size, y.words.size);
  if (!n) return false;
  let hit = 0;
  for (const w of x.words) if (y.words.has(w)) hit++;
  // One shared word is enough only when it is a long, specific one or a figure ties the lines together.
  if (n === 1) return hit === 1 && (small.nums.size > 0 || [...x.words].some((w) => w.length >= 8 && y.words.has(w)));
  return hit / n >= 0.6;
}

/**
 * For quality question titles: "Question 1 - Cemetery case scenario" and "Technical Question 1: Cemetery"
 * are the same question when they carry the same number and share a specific word.
 */
export function sameQuestion(a: string, b: string): boolean {
  if (similar(a, b)) return true;
  const x = parts(a), y = parts(b);
  if (!x.nums.size || x.nums.size !== y.nums.size || !within(x.nums, y.nums)) return false;
  return [...x.words].some((w) => w.length >= 6 && y.words.has(w));
}

/** Like dedupe, but also drops items that only reword one already there. */
export function dedupeSimilar<T>(items: T[], key: (x: T) => string, existing: string[], same: (a: string, b: string) => boolean = similar): { fresh: T[]; dupes: number } {
  const seen = [...existing];
  const fresh: T[] = [];
  for (const x of items) {
    const k = key(x);
    if (!norm(k) || seen.some((s) => same(s, k))) continue;
    seen.push(k);
    fresh.push(x);
  }
  return { fresh, dupes: items.length - fresh.length };
}

/** Drops items already in `existing` or repeated within the list, compared by their words only. */
export function dedupe<T>(items: T[], key: (x: T) => string, existing: string[]): { fresh: T[]; dupes: number } {
  const seen = new Set(existing.map(norm));
  const fresh: T[] = [];
  for (const x of items) {
    const k = norm(key(x));
    if (!k || seen.has(k)) continue;
    seen.add(k);
    fresh.push(x);
  }
  return { fresh, dupes: items.length - fresh.length };
}
