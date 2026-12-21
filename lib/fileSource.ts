// Server only: reads stored files with the signed-in user's session.
import type Anthropic from '@anthropic-ai/sdk';
import { supabaseServer } from './supabase/server';

export const BUCKET = 'tender-files';

type Doc = Anthropic.Messages.DocumentBlockParam;

/** What an extraction route reads: pasted text, or one stored tender file. */
export type Source = { text: string; docs: Doc[]; name: string };

const ext = (name: string) => name.toLowerCase().split('.').pop() || '';

async function wordText(buf: Buffer) {
  const mammoth = await import('mammoth');
  return (await mammoth.extractRawText({ buffer: buf })).value;
}

async function excelText(buf: Buffer) {
  const { default: readXlsxFile } = await import('read-excel-file/node');
  const sheets = await readXlsxFile(buf);
  return sheets
    .map((s) => `Sheet: ${s.sheet}\n` + s.data.map((row) => row.map((c) => (c == null ? '' : String(c))).join(' | ')).filter((l) => l.replace(/[\s|]/g, '')).join('\n'))
    .join('\n\n');
}

/**
 * Turns a stored tender file into a document block for the AI.
 * PDFs go by a short-lived signed link, so large files never pass through this server.
 * Word, Excel and text files are read here and sent as plain text.
 * Runs as the signed-in admin, so row level security still applies.
 */
export async function fileDoc(ref: { tenderId: string; fileId: string } | { libraryFileId: string }): Promise<{ doc: Doc; name: string }> {
  const sb = supabaseServer();
  const { data: f, error } = 'libraryFileId' in ref
    ? await sb.from('library_files').select('name, path').eq('id', ref.libraryFileId).single()
    : await sb.from('tender_files').select('name, path').eq('id', ref.fileId).eq('tender_id', ref.tenderId).single();
  if (error || !f) throw new Error('File not found');
  const name = String(f.name);
  const e = ext(name);
  if (e === 'pdf') {
    const { data, error: se } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 600);
    if (se || !data) throw new Error('Could not open the file: ' + (se?.message || 'no link'));
    return { name, doc: { type: 'document', source: { type: 'url', url: data.signedUrl }, title: name } };
  }
  const { data: blob, error: de } = await sb.storage.from(BUCKET).download(f.path);
  if (de || !blob) throw new Error('Could not download the file: ' + (de?.message || 'empty'));
  const buf = Buffer.from(await blob.arrayBuffer());
  let text = '';
  if (e === 'docx') text = await wordText(buf);
  else if (e === 'xlsx') text = await excelText(buf);
  else if (['txt', 'csv', 'md'].includes(e)) text = buf.toString('utf8');
  else throw new Error(`${name}: AI can read PDF, Word (.docx), Excel (.xlsx) and text files`);
  if (!text.trim()) throw new Error(`${name}: no readable text found`);
  return { name, doc: { type: 'document', source: { type: 'text', media_type: 'text/plain', data: text.slice(0, 400000) }, title: name } };
}

type Cell = string | number | boolean | Date | null;

/** The sheets of a stored Excel tender file, as rows of cell values. Runs as the signed-in admin. */
export async function fileSheets(tenderId: string, fileId: string): Promise<{ name: string; sheets: { sheet: string; rows: Cell[][] }[] }> {
  const sb = supabaseServer();
  const { data: f, error } = await sb.from('tender_files').select('name, path').eq('id', fileId).eq('tender_id', tenderId).single();
  if (error || !f) throw new Error('File not found');
  const name = String(f.name);
  if (ext(name) !== 'xlsx') throw new Error(`${name}: pricing forms are read from Excel (.xlsx) files`);
  const { data: blob, error: de } = await sb.storage.from(BUCKET).download(f.path);
  if (de || !blob) throw new Error('Could not download the file: ' + (de?.message || 'empty'));
  const { default: readXlsxFile } = await import('read-excel-file/node');
  const sheets = await readXlsxFile(Buffer.from(await blob.arrayBuffer()));
  return { name, sheets: sheets.map((s) => ({ sheet: s.sheet, rows: s.data as Cell[][] })) };
}

/** Reads {text}, {tenderId, fileId} or {libraryFileId} from an extraction request. */
export async function sourceFrom(body: { text?: string; tenderId?: string; fileId?: string; libraryFileId?: string }): Promise<Source | null> {
  if (body.libraryFileId || (body.tenderId && body.fileId)) {
    const { doc, name } = await fileDoc(body.libraryFileId ? { libraryFileId: String(body.libraryFileId) } : { tenderId: String(body.tenderId), fileId: String(body.fileId) });
    return { text: `(The tender document "${name}" is attached above. Read all of it, tables included.)`, docs: [doc], name };
  }
  const text = String(body.text || '');
  return text.trim() ? { text, docs: [], name: 'pasted text' } : null;
}
