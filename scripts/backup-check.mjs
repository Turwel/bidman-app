// BIDMAN Workspace: checks a backup made by scripts/backup.mjs. Reads only, changes nothing.
// Usage: node scripts/backup-check.mjs [backup folder or one dated backup]
// Confirms every table file and stored file is present and unchanged (sha256), the JSON parses,
// tenders point at clients in the backup, and compares the counts with the live database.
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const env = Object.fromEntries(
  (await readFile(join(ROOT, '.env.local'), 'utf8'))
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

let dir = resolve(process.argv[2] || env.BACKUP_DIR || join(ROOT, '..', 'BIDMAN-backups'));
const exists = async (p) => !!(await stat(p).catch(() => null));
if (!(await exists(join(dir, 'manifest.json')))) {
  const dated = (await readdir(dir)).filter((n) => /^\d{4}-\d{2}-\d{2}_\d{4}$/.test(n)).sort();
  if (!dated.length) throw new Error(`No backups in ${dir}`);
  dir = join(dir, dated[dated.length - 1]);
}

const m = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
const bad = [];
const data = {};
for (const [t, v] of Object.entries(m.tables)) {
  const body = await readFile(join(dir, 'db', `${t}.json`), 'utf8').catch(() => null);
  if (body == null) { bad.push(`${t}.json is missing`); continue; }
  if (sha(body) !== v.sha256) bad.push(`${t}.json has changed since the backup`);
  try { data[t] = JSON.parse(body); } catch { bad.push(`${t}.json is not valid JSON`); continue; }
  if (data[t].length !== v.rows) bad.push(`${t}: ${data[t].length} rows, manifest says ${v.rows}`);
}
let files = 0;
for (const [b, v] of Object.entries(m.storage)) {
  for (const f of v.list) {
    const buf = await readFile(join(dir, 'storage', b, ...f.path.split('/'))).catch(() => null);
    if (!buf) bad.push(`Missing file ${b}/${f.path}`);
    else if (sha(buf) !== f.sha256) bad.push(`Changed file ${b}/${f.path}`);
    else files++;
  }
}
// Links that a restore depends on.
const clientIds = new Set((data.clients || []).map((c) => c.id));
for (const t of data.tenders || []) if (t.client_id && !clientIds.has(t.client_id)) bad.push(`Tender "${t.title}" points at a client that is not in the backup`);
const stored = new Set(Object.entries(m.storage).flatMap(([b, v]) => v.list.map((f) => `${b}/${f.path}`)));
for (const f of [...(data.tender_files || []), ...(data.library_files || [])]) if (!stored.has(`tender-files/${f.path}`)) bad.push(`Document "${f.name}" has no stored file in the backup`);

// Live counts, to see how much has changed since.
const live = {};
if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
  const H = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, Prefer: 'count=exact' };
  for (const t of Object.keys(m.tables)) {
    const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${t}?select=id&limit=1`, { method: 'HEAD', headers: H }).catch(() => null);
    live[t] = r?.ok ? Number((r.headers.get('content-range') || '').split('/')[1]) : '?';
  }
}

console.log(`Backup: ${dir}`);
console.log(`Made: ${m.created}${m.problems.length ? `, with ${m.problems.length} problems at the time` : ''}`);
console.log(Object.entries(m.tables).map(([t, v]) => `  ${t}: ${v.rows} in backup, ${live[t] ?? '?'} live`).join('\n'));
console.log(`  files: ${files} checked`);
console.log(bad.length ? `FAILED (${bad.length}):\n  ${bad.join('\n  ')}` : 'OK: the backup is complete and unchanged.');
process.exitCode = bad.length ? 1 : 0;
