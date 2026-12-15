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

## Backups

`scripts/backup.mjs` copies every table, the sign-in accounts (emails only, no passwords) and every stored file
from Supabase to `Documents\BIDMAN-backups\<date>_<time>`, with a `manifest.json` of row counts and checksums.
It reads the keys from `.env.local` in place, only reads from Supabase, and keeps the newest 8 backups.
Set `BACKUP_DIR` in `.env.local` to save somewhere else, such as a OneDrive folder.

- Run now: `node scripts/backup.mjs`
- Check the latest backup: `node scripts/backup-check.mjs` (checksums, links between tables, and live counts)
- Windows task "BIDMAN weekly backup" runs `scripts\backup.cmd` every Monday at 09:00, or at the next start-up if missed.
  Log: `Documents\BIDMAN-backups\backup.log`

Backups hold client data. Keep the folder on this computer or in your own cloud storage, never in the repository.
