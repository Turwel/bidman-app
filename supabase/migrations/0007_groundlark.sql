-- BIDMAN Workspace: Groundlark opportunities page
-- Run once in Supabase after 0006: SQL Editor > New query > paste > Run.
-- A private bucket that holds the latest Groundlark page (public tender and planning notices).
-- Groundlark's daily refresh uploads it with the service role key; only the admin can read it.

insert into storage.buckets (id, name, public, file_size_limit)
values ('groundlark', 'groundlark', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists groundlark_admin_select on storage.objects;
create policy groundlark_admin_select on storage.objects
  for select using (bucket_id = 'groundlark' and public.is_admin());
