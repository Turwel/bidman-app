-- BIDMAN Workspace: answer version history
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Keeps earlier versions of each quality answer so they can be compared and restored.

create table if not exists public.answer_versions (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  question_id text not null,
  answer text not null default '',
  status text not null default '',
  reason text not null default '',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists answer_versions_lookup_idx
  on public.answer_versions (tender_id, question_id, created_at desc);

-- Only the admin can read or write versions. Clients never see answer text.
alter table public.answer_versions enable row level security;
drop policy if exists admin_all_answer_versions on public.answer_versions;
create policy admin_all_answer_versions on public.answer_versions
  for all using (public.is_admin()) with check (public.is_admin());
