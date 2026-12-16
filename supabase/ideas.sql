-- Kairos content ideas: run this once in Supabase → SQL Editor.
-- Each idea can have a reference link, your own words, a voice note, and an English script.

create table if not exists public.ideas (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ref_url text,
  ref_title text,
  ref_image text,
  note text not null default '',
  script text,
  voice_path text,
  voice_seconds integer,
  created_at bigint not null,
  updated_at bigint not null
);

-- File name and the day it was posted (safe to run again on an existing table).
alter table public.ideas add column if not exists name text;
alter table public.ideas add column if not exists posted_on date;

create index if not exists ideas_user_created on public.ideas (user_id, created_at desc);

alter table public.ideas enable row level security;

drop policy if exists "Own rows" on public.ideas;
create policy "Own rows" on public.ideas
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.ideas to authenticated;

-- Private storage for voice notes, one folder per user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ideas', 'ideas', false, 26214400,
  array['audio/webm', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/3gpp', 'audio/ogg', 'audio/wav']
)
on conflict (id) do nothing;

drop policy if exists "Own idea voice notes: read" on storage.objects;
create policy "Own idea voice notes: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'ideas' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Own idea voice notes: add" on storage.objects;
create policy "Own idea voice notes: add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ideas' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Own idea voice notes: remove" on storage.objects;
create policy "Own idea voice notes: remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'ideas' and (storage.foldername(name))[1] = auth.uid()::text);
