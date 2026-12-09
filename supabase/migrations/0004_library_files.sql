-- BIDMAN Workspace: source documents for the bid library
-- Run once in Supabase after 0003: SQL Editor > New query > paste > Run.
-- Keeps the documents library items were split from (company profile, policies, past bids, certificates).

-- 1. A record for each stored library document. Files sit in the tender-files bucket under library/.
create table if not exists public.library_files (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  path text not null unique,
  size bigint not null default 0,
  mime text not null default '',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.library_files enable row level security;
drop policy if exists admin_all_library_files on public.library_files;
create policy admin_all_library_files on public.library_files
  for all using (public.is_admin()) with check (public.is_admin());

-- 2. Remember which document a library item came from
alter table public.library_items add column if not exists source text not null default '';

-- 3. Allow certificates (ISO, insurance, accreditations) as their own library type
alter table public.library_items drop constraint if exists library_items_type_check;
alter table public.library_items add constraint library_items_type_check
  check (type in ('answer', 'case study', 'policy', 'CV', 'stat', 'certificate'));
