-- BIDMAN Workspace: initial schema
-- Run this once in Supabase: SQL Editor > New query > paste > Run.

-- ---------- tables ----------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_name text default '',
  contact_email text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text default '',
  role text not null default 'client' check (role in ('admin', 'client')),
  client_id uuid references public.clients (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.tenders (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients (id) on delete set null,
  title text not null default 'Untitled tender',
  buyer text default '',
  value numeric default 0,
  deadline date,
  deadline_time text default '12:00',
  portal text default '',
  procedure text default '',
  weighting text default '',
  contract_length text default '',
  notes text default '',
  stage text not null default 'new'
    check (stage in ('new', 'qualify', 'bid', 'submitted', 'won', 'lost', 'nobid')),
  score jsonb not null default '{}'::jsonb,
  decision text default '',
  decision_note text default '',
  ai_advice text default '',
  compliance jsonb not null default '[]'::jsonb,
  tasks jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  checks jsonb not null default '{}'::jsonb,
  result text default '',
  feedback text default '',
  lessons text default '',
  quality_score text default '',
  price_score text default '',
  submitted_at text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.library_items (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Untitled',
  type text not null default 'answer'
    check (type in ('answer', 'case study', 'policy', 'CV', 'stat')),
  tags text default '',
  body text default '',
  updated_at timestamptz not null default now()
);

create index if not exists tenders_client_idx on public.tenders (client_id);
create index if not exists tenders_stage_idx on public.tenders (stage);

-- ---------- helpers ----------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists tenders_touch on public.tenders;
create trigger tenders_touch before update on public.tenders
  for each row execute function public.touch_updated_at();

drop trigger if exists library_touch on public.library_items;
create trigger library_touch before update on public.library_items
  for each row execute function public.touch_updated_at();

-- Every new auth user gets a profile. Default role is 'client'.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, role, client_id)
  values (
    new.id,
    new.email,
    'client',
    nullif(new.raw_user_meta_data ->> 'client_id', '')::uuid
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role checks used by the policies below. security definer avoids policy recursion.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.my_client_id()
returns uuid language sql stable security definer set search_path = public as $$
  select client_id from public.profiles where id = auth.uid();
$$;

-- ---------- row level security ----------
alter table public.clients enable row level security;
alter table public.profiles enable row level security;
alter table public.tenders enable row level security;
alter table public.library_items enable row level security;

-- Admin (you) can do everything.
drop policy if exists admin_all_clients on public.clients;
create policy admin_all_clients on public.clients for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_all_profiles on public.profiles;
create policy admin_all_profiles on public.profiles for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_all_tenders on public.tenders;
create policy admin_all_tenders on public.tenders for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_all_library on public.library_items;
create policy admin_all_library on public.library_items for all using (public.is_admin()) with check (public.is_admin());

-- Clients: read their own profile, their own company and only their own tenders. No writes. No library.
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for select using (id = auth.uid());
drop policy if exists own_client on public.clients;
create policy own_client on public.clients for select using (id = public.my_client_id());
-- Clients never read the tenders table directly (it holds internal notes, AI advice
-- and lessons). They get a trimmed status view through this function instead.
create or replace function public.client_tender_reports()
returns table (
  id uuid, title text, buyer text, deadline date, deadline_time text,
  stage text, decision text, compliance jsonb, tasks jsonb, questions jsonb, updated_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select
    t.id, t.title, t.buyer, t.deadline, t.deadline_time, t.stage, t.decision,
    (select coalesce(jsonb_agg(jsonb_build_object(
        'req', c ->> 'req', 'status', c ->> 'status', 'evidence', c ->> 'evidence')), '[]'::jsonb)
       from jsonb_array_elements(t.compliance) c),
    (select coalesce(jsonb_agg(jsonb_build_object(
        'name', k ->> 'name', 'owner', k ->> 'owner', 'end', k ->> 'end', 'done', k -> 'done')), '[]'::jsonb)
       from jsonb_array_elements(t.tasks) k),
    (select coalesce(jsonb_agg(jsonb_build_object(
        'title', q ->> 'title', 'weight', q -> 'weight', 'status', q ->> 'status',
        'score', q -> 'review' -> 'score')), '[]'::jsonb)
       from jsonb_array_elements(t.questions) q),
    t.updated_at
  from public.tenders t
  where public.my_client_id() is not null
    and t.client_id = public.my_client_id()
    and t.stage <> 'nobid';
$$;

revoke all on function public.client_tender_reports() from public, anon;
grant execute on function public.client_tender_reports() to authenticated;
