import { adminRoute, fail, json } from '@/lib/api';
import { supabaseAdmin } from '@/lib/supabase/server';

/** Sends a portal invite email. The new user is linked to the client through user metadata. */
export const POST = adminRoute(async (req) => {
  const { clientId, email } = await req.json();
  if (!clientId || !email) return fail('clientId and email are required');
  const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(String(email).trim(), {
    data: { client_id: clientId },
    redirectTo: `${site}/auth/callback?next=/auth/set-password`,
  });
  if (error) return fail(error.message, 400);
  // Make sure the profile is linked even if it existed before.
  if (data.user) {
    const { data: existing } = await admin.from('profiles').select('role').eq('id', data.user.id).maybeSingle();
    if (existing?.role !== 'admin') {
      await admin.from('profiles').upsert({ id: data.user.id, email: data.user.email, role: 'client', client_id: clientId });
    }
  }
  return json({ ok: true });
});
