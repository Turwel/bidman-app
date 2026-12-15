-- BIDMAN Workspace: opportunity profiles for clients
-- Run once in Supabase after 0007: SQL Editor > New query > paste > Run.
-- What each client bids for, used to match Groundlark's open tenders. Existing client policies cover these columns.

alter table public.clients add column if not exists sectors text[] not null default '{}';
alter table public.clients add column if not exists keywords text not null default '';
alter table public.clients add column if not exists exclude text not null default '';
alter table public.clients add column if not exists regions text not null default '';
alter table public.clients add column if not exists min_value numeric not null default 0;
alter table public.clients add column if not exists max_value numeric not null default 0;
-- Groundlark notice ids the admin has set aside for this client.
alter table public.clients add column if not exists dismissed jsonb not null default '[]'::jsonb;
