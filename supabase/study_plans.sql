-- Kairos study plans: run this once in Supabase → SQL Editor.
-- A plan belongs to one schedule task (e.g. "Java") and holds its topics in order.

create table if not exists public.study_plans (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id text not null,
  -- [{ "id": "...", "title": "Collections", "doneOn": "2026-12-11" | null }, ...]
  topics jsonb not null default '[]'::jsonb,
  finished_ack boolean not null default false,
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists study_plans_user_task on public.study_plans (user_id, task_id);

alter table public.study_plans enable row level security;

drop policy if exists "Own rows" on public.study_plans;
create policy "Own rows" on public.study_plans
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.study_plans to authenticated;
