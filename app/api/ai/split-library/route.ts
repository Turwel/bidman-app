import { adminRoute, fail, json } from '@/lib/api';
import { completeJSON, MODEL_FAST, prompts } from '@/lib/ai';
import { cleanDepartments } from '@/lib/departments';
import { LIBRARY_TYPES } from '@/lib/constants';
import { sourceFrom } from '@/lib/fileSource';
import { supabaseServer } from '@/lib/supabase/server';
import type { LibraryType } from '@/lib/types';

export const runtime = 'nodejs';
// Long documents give long replies. Vercel allows up to 300 seconds with fluid compute.
export const maxDuration = 300;

type Raw = { title?: unknown; type?: unknown; tags?: unknown; departments?: unknown; body?: unknown; expires_on?: unknown; issues?: unknown };

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const POST = adminRoute(async (req) => {
  const src = await sourceFrom(await req.json());
  if (!src) return fail('Upload a document first');
  const { data } = await supabaseServer().from('library_items').select('title').limit(300);
  const existing = ((data as { title: string }[]) || []).map((x) => x.title);
  const r = await completeJSON<{ items?: Raw[] }>(prompts.splitLibrary(src.text, existing), MODEL_FAST, 20000, src.docs);
  const items = (r.items || [])
    .map((x) => {
      const type = str(x.type) as LibraryType;
      return {
        title: str(x.title).slice(0, 200),
        type: LIBRARY_TYPES.includes(type) ? type : 'answer',
        tags: str(x.tags).slice(0, 300),
        departments: cleanDepartments(x.departments),
        expires_on: /^\d{4}-\d{2}-\d{2}$/.test(str(x.expires_on)) ? str(x.expires_on) : null,
        body: str(x.body),
        issues: (Array.isArray(x.issues) ? x.issues : []).map(str).filter(Boolean).slice(0, 3).map((s) => s.slice(0, 200)),
      };
    })
    .filter((x) => x.title && x.body);
  return json({ items, source: src.name });
});
