-- BIDMAN Workspace: lessons learned from buyer debriefs
-- Run once in Supabase after 0009: SQL Editor > New query > paste > Run.
-- Holds the winning bidder's scores and the lessons taken from a tender's debrief:
-- {"winner_quality": "", "winner_price": "", "source": "", "lessons": [{"id","topic","kind","text","question","status","created_on"}]}
-- Per question buyer scores live inside the existing questions column.
-- Admin only: the existing admin_all policy on tenders covers it, and client_tender_reports() does not return it.

alter table public.tenders add column if not exists debrief jsonb not null default '{}'::jsonb;
