-- ============================================================================
-- Slotted — migration v2: "repeats weekly" support for events + tasks
-- Paste into: Supabase Dashboard → SQL Editor → New query → Run
-- Safe to re-run (every column uses IF NOT EXISTS).
-- Only needed if you already ran supabase_schema.sql before this feature
-- existed — a brand new project can just run the updated supabase_schema.sql
-- instead and skip this file.
-- ============================================================================

alter table public.events
  add column if not exists recurring boolean not null default true,
  add column if not exists date date;

alter table public.tasks
  add column if not exists recurring boolean not null default false,
  add column if not exists recur_day int;
