-- Kairos vision board: run once in Supabase → SQL Editor (after schema.sql).
-- Photos live in a private Storage bucket, one folder per user; this table lists them.

create table if not exists public.vision_items (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  path        text not null,                 -- <user_id>/<id>.<ext> inside the "vision" bucket
  period      text not null check (period in ('day', 'week', 'month', 'year')),
  ends_at     bigint not null,               -- ms; when the day/week/month/year it was added for ends
  width       int not null default 0,
  height      int not null default 0,
  kept        boolean not null default false, -- kept after its period ended
  created_at  bigint not null
);

alter table public.vision_items enable row level security;

drop policy if exists "Own vision items" on public.vision_items;
create policy "Own vision items" on public.vision_items
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.vision_items from anon;
grant select, insert, update, delete on public.vision_items to authenticated;

-- Private bucket: nothing is public; the app reads photos through short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vision', 'vision', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif'])
on conflict (id) do nothing;

-- Each signed-in user can only touch files in the folder named after their own id.
drop policy if exists "Own vision photos: read" on storage.objects;
create policy "Own vision photos: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'vision' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Own vision photos: add" on storage.objects;
create policy "Own vision photos: add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'vision' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Own vision photos: remove" on storage.objects;
create policy "Own vision photos: remove" on storage.objects
  for delete to authenticated
  using (bucket_id = 'vision' and (storage.foldername(name))[1] = auth.uid()::text);
