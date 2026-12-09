# BIDMAN Workspace

Tender pipeline, bid/no-bid scoring, compliance matrix, bid plan, AI drafting and review, bid library,
and a client portal. Built with Next.js, Supabase and the Anthropic API.

Turkish step-by-step setup: see **KURULUM.md**.

## Quick setup
1. Create a Supabase project. In SQL Editor run `supabase/migrations/0001_init.sql`.
2. Authentication > Users > Add user: create your own account (auto confirm).
3. Make yourself admin in SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```
4. Authentication > URL Configuration: set Site URL to your app URL and add `https://your-domain/auth/callback` to Redirect URLs (also `http://localhost:3000/auth/callback` for local use).
5. Authentication > Providers > Email: turn off "Allow new users to sign up" so only invited people get in.
6. Copy `.env.example` to `.env.local` and fill in the values.
7. `npm install` then `npm run dev`.

## Deploy
Push to GitHub, import the repo in Vercel, add the same environment variables, deploy, then add your domain
under Vercel > Settings > Domains. Update `NEXT_PUBLIC_SITE_URL` and the Supabase URL settings to the live domain.

## Client portal
Clients page > add a client > "Invite to portal". The client receives an email, sets a password and only sees
their own tenders as status reports.
