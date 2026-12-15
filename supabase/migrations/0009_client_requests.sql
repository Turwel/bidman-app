-- BIDMAN Workspace: requests to clients in the portal
-- Run once in Supabase after 0008: SQL Editor > New query > paste > Run.
-- The admin asks a client for evidence or for approval of an answer. The client replies in the portal.
-- Clients can read their own requests and can reply only through client_respond(), never by writing to the table.

-- 1. Requests
create table if not exists public.client_requests (
  id uuid primary key default gen_random_uuid(),
  tender_id uuid not null references public.tenders (id) on delete cascade,
  kind text not null check (kind in ('evidence', 'approval')),
  title text not null,
  detail text not null default '',
  due date,
  -- For approvals: the question and the answer text as shared with the client.
  question_id text not null default '',
  shared_text text not null default '',
  status text not null default 'open' check (status in ('open', 'answered', 'approved', 'changes', 'closed')),
  response text not null default '',
  -- Files the client uploaded: [{"name": "...", "path": "client/<tender>/<request>/...", "size": 123}]
  files jsonb not null default '[]'::jsonb,
  responded_at timestamptz,
  responded_by uuid references auth.users (id) on delete set null,
  -- False until the admin has looked at the latest reply.
  reviewed boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists client_requests_tender_idx on public.client_requests (tender_id, created_at desc);
create index if not exists client_requests_unreviewed_idx on public.client_requests (reviewed) where reviewed = false;

alter table public.client_requests enable row level security;

drop policy if exists admin_all_client_requests on public.client_requests;
create policy admin_all_client_requests on public.client_requests
  for all using (public.is_admin()) with check (public.is_admin());

-- Clients see requests on their own tenders only (not on no-bid tenders, which the portal hides).
drop policy if exists client_read_requests on public.client_requests;
create policy client_read_requests on public.client_requests
  for select using (
    public.my_client_id() is not null
    and exists (
      select 1 from public.tenders t
      where t.id = client_requests.tender_id and t.client_id = public.my_client_id() and t.stage <> 'nobid'
    )
  );

-- 2. True when the storage path is client/<tender>/<request>/<file> for an open request on the caller's own tender.
create or replace function public.client_can_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select true
    from public.client_requests r
    join public.tenders t on t.id = r.tender_id
    where split_part(p_path, '/', 1) = 'client'
      and t.id::text = split_part(p_path, '/', 2)
      and r.id::text = split_part(p_path, '/', 3)
      and split_part(p_path, '/', 4) <> ''
      and split_part(p_path, '/', 5) = ''
      and public.my_client_id() is not null
      and t.client_id = public.my_client_id()
      and t.stage <> 'nobid'
      and r.status = 'open'
  ), false);
$$;
revoke all on function public.client_can_upload(text) from public, anon;
grant execute on function public.client_can_upload(text) to authenticated;

-- 3. The client's reply. Checks ownership and status, and only changes the reply fields.
create or replace function public.client_respond(p_id uuid, p_decision text, p_response text, p_files jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.client_requests;
  f jsonb;
  prefix text;
begin
  if public.my_client_id() is null then raise exception 'Not allowed'; end if;
  select cr.* into r
  from public.client_requests cr join public.tenders t on t.id = cr.tender_id
  where cr.id = p_id and t.client_id = public.my_client_id() and t.stage <> 'nobid'
  for update of cr;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'open' then raise exception 'This request has already been answered'; end if;

  if r.kind = 'evidence' and p_decision <> 'answered' then raise exception 'Invalid reply'; end if;
  if r.kind = 'approval' and p_decision not in ('approved', 'changes') then raise exception 'Invalid reply'; end if;
  if p_decision = 'changes' and coalesce(trim(p_response), '') = '' then raise exception 'Say what should change'; end if;
  if r.kind = 'evidence' and coalesce(trim(p_response), '') = '' and jsonb_array_length(coalesce(p_files, '[]'::jsonb)) = 0 then
    raise exception 'Add a file or a note';
  end if;

  -- Files must sit in this request's own folder and be at most 20.
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 20 then
    raise exception 'Too many files';
  end if;
  prefix := 'client/' || r.tender_id::text || '/' || r.id::text || '/';
  for f in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    if left(coalesce(f ->> 'path', ''), length(prefix)) <> prefix or position('/' in substr(f ->> 'path', length(prefix) + 1)) > 0 then
      raise exception 'Invalid file';
    end if;
  end loop;

  update public.client_requests set
    status = p_decision,
    response = left(coalesce(p_response, ''), 5000),
    files = (select coalesce(jsonb_agg(jsonb_build_object(
               'name', left(coalesce(x ->> 'name', ''), 200),
               'path', x ->> 'path',
               'size', coalesce((x ->> 'size')::bigint, 0))), '[]'::jsonb)
             from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) x),
    responded_at = now(),
    responded_by = auth.uid(),
    reviewed = false
  where id = r.id;
end;
$$;
revoke all on function public.client_respond(uuid, text, text, jsonb) from public, anon;
grant execute on function public.client_respond(uuid, text, text, jsonb) to authenticated;

-- 4. Storage: clients may upload into an open request's folder and read files in their own tenders' client folders.
-- They cannot change or delete files. The admin policies from 0003 still cover everything in the bucket.
drop policy if exists tender_files_client_insert on storage.objects;
create policy tender_files_client_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'tender-files' and public.client_can_upload(name));

drop policy if exists tender_files_client_select on storage.objects;
create policy tender_files_client_select on storage.objects
  for select to authenticated using (
    bucket_id = 'tender-files'
    and split_part(name, '/', 1) = 'client'
    and public.my_client_id() is not null
    and exists (
      select 1 from public.tenders t
      where t.id::text = split_part(name, '/', 2) and t.client_id = public.my_client_id()
    )
  );
