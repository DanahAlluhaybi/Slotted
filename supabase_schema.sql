-- ============================================================================
-- Slotted — Supabase schema + Row Level Security
-- Paste this whole file into: Supabase Dashboard → SQL Editor → New query → Run
-- Safe to re-run (uses IF NOT EXISTS / DROP POLICY IF EXISTS).
-- ============================================================================

-- ---------- profiles ----------
-- One row per signed-up user, holds the display name shown in the app.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: select own" on public.profiles;
create policy "profiles: select own" on public.profiles
  for select using (id = auth.uid());

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update using (id = auth.uid());

-- Auto-create a profile row (with the name typed at signup) whenever a new
-- auth user is created, so the app never has to do that itself.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, new.raw_user_meta_data ->> 'full_name');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ---------- events (fixed commitments: work, meetings, personal, recurring or one-time) ----------
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  day int not null,               -- 0=Sunday .. 6=Saturday (used when recurring = true)
  start int not null,             -- minutes since midnight
  "end" int not null,             -- minutes since midnight
  category text not null,         -- fixed | work | meeting | personal
  recurring boolean not null default true,  -- true = repeats every week on `day`
  date date,                                -- set only when recurring = false: one-time date
  created_at timestamptz not null default now()
);

alter table public.events enable row level security;

drop policy if exists "events: owner all" on public.events;
create policy "events: owner all" on public.events
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create index if not exists events_user_id_idx on public.events(user_id);

-- ---------- tasks ----------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  duration_minutes int not null,
  priority text not null default 'medium',   -- low | medium | high
  deadline date,
  preferred_time_of_day text,                -- morning | afternoon | evening | null
  scheduled jsonb,                            -- { dateKey, start, end } | null
  recurring boolean not null default false,  -- true = renews itself weekly on `recur_day`
  recur_day int,                              -- 0=Sunday .. 6=Saturday, set only when recurring = true
  created_at timestamptz not null default now()
);

alter table public.tasks enable row level security;

drop policy if exists "tasks: owner all" on public.tasks;
create policy "tasks: owner all" on public.tasks
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create index if not exists tasks_user_id_idx on public.tasks(user_id);

-- ---------- settings (one row per user) ----------
create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  work_start int not null default 480,   -- 8:00 AM
  work_end int not null default 1320     -- 10:00 PM
);

alter table public.settings enable row level security;

drop policy if exists "settings: owner all" on public.settings;
create policy "settings: owner all" on public.settings
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================================
-- Done. Every table is scoped to auth.uid(), so each signed-in user only
-- ever sees their own rows — Postgres enforces this at the database level,
-- not just in the app's code.
-- ============================================================================
