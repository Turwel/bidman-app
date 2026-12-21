-- BIDMAN Workspace: subcontract packages
-- Run once in Supabase after 0011: SQL Editor > New query > paste > Run.
-- A tender is either a public tender (kind 'tender') or a subcontract package sent by a main contractor (kind 'package').
-- package: what the contractor's portal page says (contractor, package number and title, release and end dates,
--   how long rates are fixed, what to price), plus the pasted page itself.
-- pricing: the items of the pricing forms, each marked in or out of the package scope, with rates entered by the bid manager.
-- commercial: risks in the contractor's terms, and who provides what (our price or the contractor's attendances).
-- No new table: the existing tenders policies (admin only) cover these columns, and client_tender_reports()
-- names its columns, so none of this reaches the client portal.

alter table public.tenders add column if not exists kind text not null default 'tender';
alter table public.tenders add column if not exists package jsonb not null default '{}'::jsonb;
alter table public.tenders add column if not exists pricing jsonb not null default '[]'::jsonb;
alter table public.tenders add column if not exists commercial jsonb not null default '{}'::jsonb;

do $$ begin
  alter table public.tenders add constraint tenders_kind_check check (kind in ('tender', 'package'));
exception when duplicate_object then null; end $$;
