-- Kairos database schema.
-- Run once in your Supabase project: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to run again; it only creates what's missing.

-- ——— Tasks ———
create table if not exists public.tasks (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null,
  time        integer,                      -- start, minutes since midnight (null = anytime)
  end_time    integer,                      -- end, minutes since midnight
  color       text not null default 'amber',
  repeat      text not null default 'once', -- once | daily | weekdays | custom
  days        integer[] not null default '{}', -- 0 = Sunday … 6 = Saturday, for 'custom'
  date        text not null,                -- YYYY-MM-DD: the day, or the start day for repeats
  reminder    integer,                      -- minutes before start; null = off
  created_at  bigint not null,              -- client timestamp (ms), keeps list order stable
  updated_at  timestamptz not null default now()
);

create index if not exists tasks_user_id_idx on public.tasks (user_id);

-- ——— Ticked-off days ———
create table if not exists public.completions (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id     text not null references public.tasks (id) on delete cascade,
  day         text not null,                -- YYYY-MM-DD
  created_at  timestamptz not null default now(),
  primary key (user_id, task_id, day)
);

-- ——— Keep updated_at current ———
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();

-- ——— Row level security: each person sees and changes only their own rows ———
alter table public.tasks enable row level security;
alter table public.completions enable row level security;

grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update, delete on public.completions to authenticated;

drop policy if exists "Own tasks" on public.tasks;
create policy "Own tasks" on public.tasks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Own completions" on public.completions;
create policy "Own completions" on public.completions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ——— Realtime: other devices hear about changes straight away ———
alter table public.tasks replica identity full;
alter table public.completions replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
  ) then
    alter publication supabase_realtime add table public.tasks;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'completions'
  ) then
    alter publication supabase_realtime add table public.completions;
  end if;
end $$;
