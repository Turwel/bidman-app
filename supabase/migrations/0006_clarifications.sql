-- BIDMAN Workspace: clarification log
-- Run once in Supabase after 0005: SQL Editor > New query > paste > Run.
-- Questions raised with the buyer and the buyer's official answers, linked to the quality questions they affect.
-- Internal to BIDMAN: client_tender_reports() does not return them.

alter table public.tenders add column if not exists clarifications jsonb not null default '[]'::jsonb;

-- Last date the buyer accepts clarification questions.
alter table public.tenders add column if not exists clarify_by date;
