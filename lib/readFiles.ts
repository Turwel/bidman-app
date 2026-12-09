'use client';

/** Largest PDF we send to the server (Vercel caps request bodies at 4.5 MB, base64 adds a third). */
export const MAX_PDF_MB = 3;

export type ReadResult = {
  /** Text from Word, Excel and plain text files, with a heading per file. */
  text: string;
  /** PDFs to be read by the AI directly, as base64. */
  pdfs: { name: string; data: string }[];
  /** Files that could not be read, with the reason. */
  skipped: string[];
};

const ext = (name: string) => name.toLowerCase().split('.').pop() || '';

function toBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function excelText(file: File) {
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const sheets = await readXlsxFile(file);
  return sheets
    .map((s) => `Sheet: ${s.sheet}\n` + s.data.map((row) => row.map((c) => (c == null ? '' : String(c))).join(' | ')).filter((l) => l.replace(/[\s|]/g, '')).join('\n'))
    .join('\n\n');
}

async function wordText(file: File) {
  const mammoth = await import('mammoth');
  const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return r.value;
}

/** Turns uploaded tender files into text the AI routes can read. Runs in the browser. */
export async function readTenderFiles(files: File[]): Promise<ReadResult> {
  const parts: string[] = [];
  const pdfs: ReadResult['pdfs'] = [];
  const skipped: string[] = [];
  for (const f of files) {
    try {
      const e = ext(f.name);
      if (e === 'pdf') {
        if (f.size > MAX_PDF_MB * 1024 * 1024) { skipped.push(`${f.name}: larger than ${MAX_PDF_MB} MB, split it or paste the text`); continue; }
        pdfs.push({ name: f.name, data: toBase64(await f.arrayBuffer()) });
      } else if (e === 'docx') {
        parts.push(`=== ${f.name} ===\n${await wordText(f)}`);
      } else if (e === 'xlsx') {
        parts.push(`=== ${f.name} ===\n${await excelText(f)}`);
      } else if (['txt', 'csv', 'md'].includes(e)) {
        parts.push(`=== ${f.name} ===\n${await f.text()}`);
      } else {
        skipped.push(`${f.name}: use PDF, Word (.docx), Excel (.xlsx) or text files`);
      }
    } catch (err) {
      skipped.push(`${f.name}: could not be read (${(err as Error).message})`);
    }
  }
  return { text: parts.join('\n\n').trim(), pdfs, skipped };
}

export const ACCEPT = '.pdf,.docx,.xlsx,.txt,.csv,.md';

/**
 * Reads the files, then calls an extraction route once for all text files and once per PDF,
 * and merges the arrays found under `key` in each reply.
 */
export async function extractFromFiles<T>(url: string, key: string, files: File[]): Promise<{ results: T[]; skipped: string[] }> {
  const { postJSON } = await import('./aiClient');
  const { text, pdfs, skipped } = await readTenderFiles(files);
  const results: T[] = [];
  const calls: { text?: string; pdf?: { name: string; data: string } }[] = [
    ...(text ? [{ text }] : []),
    ...pdfs.map((pdf) => ({ pdf })),
  ];
  for (const body of calls) {
    try {
      const r = await postJSON<Record<string, T[]>>(url, body);
      results.push(...(r[key] || []));
    } catch (e) {
      skipped.push(`${body.pdf?.name || 'Word, Excel and text files'}: ${(e as Error).message}`);
    }
  }
  return { results, skipped };
}
