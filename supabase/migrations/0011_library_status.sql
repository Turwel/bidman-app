-- BIDMAN Workspace: approval status for bid library items
-- Run once in Supabase after 0010: SQL Editor > New query > paste > Run.
-- draft: needs checking before reuse. approved: the current master version, used by AI drafts.
-- archived: kept for reference, never offered as evidence.
-- review_note says what to check before approving (set by the import check or when saved from a tender).
-- No new table: the existing library_items policies (admin only) cover these columns.

alter table public.library_items add column if not exists status text not null default 'approved';
alter table public.library_items add column if not exists review_note text not null default '';

do $$ begin
  alter table public.library_items add constraint library_items_status_check check (status in ('draft', 'approved', 'archived'));
exception when duplicate_object then null; end $$;

create index if not exists library_items_status_idx on public.library_items (status);
