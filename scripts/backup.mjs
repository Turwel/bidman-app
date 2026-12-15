// BIDMAN Workspace: full backup of the Supabase data and files to this computer.
// Usage: node scripts/backup.mjs [backup folder]
// Default folder: BACKUP_DIR in .env.local, else Documents\BIDMAN-backups next to this project.
// Reads the keys from .env.local in place and never prints them. Only reads from Supabase, never writes.
// Each run makes a dated folder with db/*.json, storage/<bucket>/..., users.json and manifest.json,
// and keeps the newest KEEP backups.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TABLES = ['clients', 'tenders', 'library_items', 'library_files', 'tender_files', 'answer_versions', 'client_requests', 'profiles'];
const KEEP = 8;

const env = Object.fromEntries(
  (await readFile(join(ROOT, '.env.local'), 'utf8'))
    .split(/\r?\n/)
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local');
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };

const base = resolve(process.argv[2] || env.BACKUP_DIR || join(ROOT, '..', 'BIDMAN-backups'));
const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
const out = join(base, stamp);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

async function get(path, init = {}) {
  const r = await fetch(URL_ + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${path.split('?')[0]}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}

/** Every row of a table, 1000 at a time. */
async function table(name) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await get(`/rest/v1/${name}?select=*&order=id`, { headers: { Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } });
    const page = await r.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

/** Every file path in a bucket, walking into folders. */
async function list(bucket, prefix = '') {
  const files = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await get(`/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    const page = await r.json();
    for (const x of page) {
      const path = prefix ? `${prefix}/${x.name}` : x.name;
      if (x.id === null) files.push(...(await list(bucket, path)));
      else if (x.name !== '.emptyFolderPlaceholder') files.push({ path, size: x.metadata?.size ?? null });
    }
    if (page.length < 1000) return files;
  }
}

const manifest = { created: now.toISOString(), project: new URL(URL_).hostname.split('.')[0], tables: {}, storage: {}, users: 0, problems: [] };
await mkdir(join(out, 'db'), { recursive: true });

for (const t of TABLES) {
  try {
    const rows = await table(t);
    const body = JSON.stringify(rows, null, 1);
    await writeFile(join(out, 'db', `${t}.json`), body);
    manifest.tables[t] = { rows: rows.length, sha256: sha(body) };
  } catch (e) {
    manifest.problems.push(`Table ${t}: ${e.message}`);
  }
}

// Sign-in accounts: email and role details only. Passwords are never readable; people would be invited again.
try {
  const users = [];
  for (let page = 1; ; page++) {
    const r = await get(`/auth/v1/admin/users?page=${page}&per_page=200`);
    const batch = (await r.json()).users || [];
    users.push(...batch.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at, user_metadata: u.user_metadata })));
    if (batch.length < 200) break;
  }
  await writeFile(join(out, 'users.json'), JSON.stringify(users, null, 1));
  manifest.users = users.length;
} catch (e) {
  manifest.problems.push(`Users: ${e.message}`);
}

const buckets = (await (await get('/storage/v1/bucket')).json()).map((b) => b.id);
for (const b of buckets) {
  const entry = (manifest.storage[b] = { files: 0, bytes: 0, list: [] });
  let files = [];
  try { files = await list(b); } catch (e) { manifest.problems.push(`Bucket ${b}: ${e.message}`); continue; }
  for (const f of files) {
    try {
      const r = await get(`/storage/v1/object/${b}/${f.path.split('/').map(encodeURIComponent).join('/')}`);
      const buf = Buffer.from(await r.arrayBuffer());
      if (f.size != null && buf.length !== f.size) throw new Error(`size ${buf.length}, expected ${f.size}`);
      const dest = join(out, 'storage', b, ...f.path.split('/'));
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, buf);
      entry.files++;
      entry.bytes += buf.length;
      entry.list.push({ path: f.path, size: buf.length, sha256: sha(buf) });
    } catch (e) {
      manifest.problems.push(`File ${b}/${f.path}: ${e.message}`);
    }
  }
}

await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 1));

// Keep the newest KEEP complete backups. Only removes dated folders this script made.
const dated = (await readdir(base, { withFileTypes: true }))
  .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}_\d{4}$/.test(d.name))
  .map((d) => d.name)
  .sort()
  .reverse();
const removed = [];
if (!manifest.problems.length) {
  for (const old of dated.slice(KEEP)) { await rm(join(base, old), { recursive: true, force: true }); removed.push(old); }
}

const mb = (n) => (n / 1024 / 1024).toFixed(1);
const lines = [
  `Backup ${stamp} saved to ${out}`,
  `Tables: ${Object.entries(manifest.tables).map(([t, v]) => `${t} ${v.rows}`).join(', ')}`,
  `Users: ${manifest.users}`,
  `Files: ${Object.entries(manifest.storage).map(([b, v]) => `${b} ${v.files} (${mb(v.bytes)} MB)`).join(', ')}`,
  removed.length ? `Removed old backups: ${removed.join(', ')}` : '',
  manifest.problems.length ? `PROBLEMS (${manifest.problems.length}):\n  ${manifest.problems.join('\n  ')}` : 'No problems.',
].filter(Boolean);
console.log(lines.join('\n'));
await writeFile(join(base, 'last-run.txt'), lines.join('\n') + '\n');
process.exitCode = manifest.problems.length ? 1 : 0;
