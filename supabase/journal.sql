-- Kairos journal: run this once in Supabase → SQL Editor.
-- Each row is one chat bubble on a day: your words and photos.

create table if not exists public.journal (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null,                       -- "YYYY-MM-DD"
  author text not null check (author in ('me', 'kai')),
  body text not null default '',
  image_path text,                         -- path in the private "journal" bucket
  mood text,                               -- an emoji, for mood bubbles
  created_at bigint not null,
  updated_at bigint not null
);

create index if not exists journal_user_day on public.journal (user_id, day);

alter table public.journal enable row level security;

drop policy if exists "Own rows" on public.journal;
create policy "Own rows" on public.journal
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.journal to authenticated;

-- Private storage for journal photos, one folder per user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('journal', 'journal', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'])
on conflict (id) do nothing;

drop policy if exists "Own journal photos: read" on storage.objects;
create policy "Own journal photos: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'journal' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Own journal photos: add" on storage.objects;
create policy "Own journal photos: add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'journal' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Own journal photos: remove" on storage.objects;
create policy "Own journal photos: remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'journal' and (storage.foldername(name))[1] = auth.uid()::text);
