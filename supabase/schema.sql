-- MateLab: one private row of saved data per signed-in user.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.

create table if not exists public.user_data (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  chesscom_username text,
  puzzle_stats jsonb,          -- rating, played, streak, best, history
  my_puzzles jsonb,            -- puzzles made from your own reviewed games
  my_puzzles_solved jsonb,     -- ids of those you have solved
  settings jsonb not null default '{}'::jsonb, -- review depth now; board settings later
  updated_at timestamptz not null default now()
);

-- Added for Openings (safe to run again on an existing table).
alter table public.user_data add column if not exists opening_progress jsonb; -- lines learned, practice results
alter table public.user_data add column if not exists repertoire jsonb;       -- your White and Black repertoires
alter table public.user_data add column if not exists opening_cards jsonb;    -- drill cards (spaced repetition)

-- Row Level Security: each person can only see and change their own row.
alter table public.user_data enable row level security;

grant select, insert, update, delete on public.user_data to authenticated;

drop policy if exists "Read own data" on public.user_data;
create policy "Read own data" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Create own data" on public.user_data;
create policy "Create own data" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Update own data" on public.user_data;
create policy "Update own data" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "Delete own data" on public.user_data;
create policy "Delete own data" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);
