-- BIDMAN Workspace: company departments on tenders and library items
-- Run once in Supabase after 0013: SQL Editor > New query > paste > Run.
-- departments: which of the company's departments a tender is for, or a library item belongs to
--   (names in lib/departments.ts). Empty on a library item means it is true for the whole company.
-- No new table: the existing admin-only policies on tenders and library_items cover these columns, and
-- client_tender_reports() names its columns, so none of it reaches the client portal.

alter table public.tenders add column if not exists departments text[] not null default '{}';
alter table public.library_items add column if not exists departments text[] not null default '{}';

alter table public.tenders drop constraint if exists tenders_departments_check;
alter table public.tenders add constraint tenders_departments_check
  check (departments <@ array['grounds', 'highways', 'landscaping']::text[]);
alter table public.library_items drop constraint if exists library_items_departments_check;
alter table public.library_items add constraint library_items_departments_check
  check (departments <@ array['grounds', 'highways', 'landscaping']::text[]);
