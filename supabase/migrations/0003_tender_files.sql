-- BIDMAN Workspace: tender documents in Supabase Storage
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Stores uploaded tender packs, specifications and evidence per tender. Admin only.

-- 1. A record for each stored file
create table if not exists public.tender_files (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  name text not null,
  path text not null unique,
  size bigint not null default 0,
  mime text not null default '',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists tender_files_tender_idx on public.tender_files (tender_id, created_at desc);

alter table public.tender_files enable row level security;
drop policy if exists admin_all_tender_files on public.tender_files;
create policy admin_all_tender_files on public.tender_files
  for all using (public.is_admin()) with check (public.is_admin());

-- 2. A private storage bucket, 30 MB per file
insert into storage.buckets (id, name, public, file_size_limit)
values ('tender-files', 'tender-files', false, 31457280)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- 3. Only the admin can read, upload, change or delete files in the bucket. Clients have no access.
drop policy if exists tender_files_admin_select on storage.objects;
create policy tender_files_admin_select on storage.objects
  for select using (bucket_id = 'tender-files' and public.is_admin());

drop policy if exists tender_files_admin_insert on storage.objects;
create policy tender_files_admin_insert on storage.objects
  for insert with check (bucket_id = 'tender-files' and public.is_admin());

drop policy if exists tender_files_admin_update on storage.objects;
create policy tender_files_admin_update on storage.objects
  for update using (bucket_id = 'tender-files' and public.is_admin())
  with check (bucket_id = 'tender-files' and public.is_admin());

drop policy if exists tender_files_admin_delete on storage.objects;
create policy tender_files_admin_delete on storage.objects
  for delete using (bucket_id = 'tender-files' and public.is_admin());
