-- BIDMAN Workspace: measurements on site photos, drawings and maps
-- Run once in Supabase after 0012: SQL Editor > New query > paste > Run.
-- takeoff: the scale set on each picture (pixels per metre, from a line of known length) and the
--   lines, areas and counts drawn on it, each optionally linked to a pricing item as its quantity.
-- No new table: the existing tenders policies (admin only) cover this column, and client_tender_reports()
-- names its columns, so none of it reaches the client portal.

alter table public.tenders add column if not exists takeoff jsonb not null default '{}'::jsonb;
