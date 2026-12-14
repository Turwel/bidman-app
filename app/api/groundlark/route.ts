import { adminOrNull } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const page = (title: string, text: string) => `<!doctype html><html lang="en-GB"><meta charset="utf-8"><title>${title}</title>
<body style="font:15px/1.5 'Segoe UI',Arial,sans-serif;color:#1b2433;background:#eef1f5;display:grid;place-items:center;min-height:90vh;margin:0">
<div style="max-width:520px;background:#fff;border:1px solid #dde3ea;border-radius:14px;padding:24px 28px"><h2 style="margin-top:0">${title}</h2><p>${text}</p></div></body></html>`;

/**
 * Serves the latest Groundlark page to the admin, read from the private "groundlark" bucket.
 * The CSP sandbox gives it its own opaque origin, so its scripts cannot reach BIDMAN's session or data.
 */
export async function GET() {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads',
    'X-Content-Type-Options': 'nosniff',
  };
  if (!(await adminOrNull())) return new Response(page('Not allowed', 'Sign in to BIDMAN as the admin to see Groundlark.'), { status: 401, headers });
  const { data, error } = await supabaseServer().storage.from('groundlark').download('index.html');
  if (error || !data) {
    const missing = /not found|bucket/i.test(error?.message || '');
    return new Response(page('Groundlark is not here yet', missing
      ? 'No Groundlark page has been uploaded. Run the daily refresh in the SiteLink folder (scripts\\daily_refresh.cmd) once it is set up to publish to BIDMAN.'
      : 'Could not load the Groundlark page: ' + (error?.message || 'unknown error')), { status: 404, headers });
  }
  return new Response(await data.text(), { headers });
}
