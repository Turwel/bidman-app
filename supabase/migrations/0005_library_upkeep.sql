-- BIDMAN Workspace: keeping the bid library current
-- Run once in Supabase after 0004: SQL Editor > New query > paste > Run.
-- Expiry dates for certificates, insurance and registrations, and when each item was last checked.

alter table public.library_items add column if not exists expires_on date;
alter table public.library_items add column if not exists reviewed_at timestamptz;

-- Existing items count as checked when they were last changed.
update public.library_items set reviewed_at = updated_at where reviewed_at is null;

create index if not exists library_items_expiry_idx on public.library_items (expires_on) where expires_on is not null;

-- Tender-specific submission checklist, built by AI from the tender documents.
-- Internal to BIDMAN: client_tender_reports() does not return it.
alter table public.tenders add column if not exists submission_list jsonb not null default '[]'::jsonb;
