# BIDMAN Workspace

Bid and tender management app for BIDMAN, a UK freelance bid consultancy run by Emrah Arsal.
Emrah (admin) runs tenders for several client companies. Each client can log in to a read-only portal
that shows only their own tenders.

## Stack
- Next.js 14 App Router, TypeScript, React 18. Plain global CSS in `app/globals.css` (no Tailwind).
- Supabase: Postgres, auth (email + password, invite emails) and row level security.
- Anthropic API for AI features, called only from server route handlers in `app/api/ai/*`.
- Hosted on Vercel.

## Commands
- `npm run dev`: local dev server on http://localhost:3000
- `npm run build`: production build (run before every commit)
- `npm run typecheck`: TypeScript check

## Structure
- `app/(admin)/*`: admin-only pages (dashboard, tenders/[id], clients, library). Guarded by `requireAdmin()` in the group layout.
- `app/portal/*`: client portal, server components, reads data only through the `client_tender_reports()` RPC.
- `app/api/ai/*`: AI routes wrapped in `adminRoute()` from `lib/api.ts`. Prompts live in `lib/ai.ts`.
- `app/api/clients/invite`: sends Supabase invite emails using the service role key.
- `components/Workspace.tsx`: client-side store for admin pages. Loads tenders, clients and library once and saves tender edits with a debounced per-tender queue (`saveTender(id, patch, delay)`).
- `components/tender/*`: one file per tender tab. `useTender(id)` gives `t`, `save`, `setItem`, `removeItem`.
- `supabase/migrations/*.sql`: schema, triggers, RLS policies. Add new numbered files, never edit applied ones.

## Data model
- `tenders` keeps compliance items, tasks, questions, score and checks as JSONB columns (mirrors the original single-file app). Types in `lib/types.ts`.
- `profiles.role` is `admin` or `client`. New auth users default to `client`. Promote Emrah with SQL (see README).
- Clients never select from `tenders` directly. `client_tender_reports()` returns a trimmed view without internal notes, AI advice, answers or lessons.

## Rules
- British English in all UI text and AI prompts. No em dashes in generated text.
- Never call the Anthropic API or use the service role key from client components.
- Keep row level security on every table. Any new table needs policies in a new migration.
- AI must never invent facts: drafts use [placeholders] for missing facts. Keep that rule in prompts.
- Keep the visual style: midnight navy sidebar with the light logo (`public/logo-light.png`), cool grey background, single green accent, brick red only for risk. Use `public/logo.png` only on light backgrounds.

## Ideas for next steps
- File uploads to Supabase Storage (tender packs, evidence certificates) with AI reading PDFs and Word files directly.
- Comments and approvals from clients in the portal (write access through a dedicated RPC).
- Email reminders for deadlines (Vercel cron + Resend).
- Normalise questions and compliance into their own tables if reporting across tenders is needed.
- Usage tracking per client for AI cost control.
