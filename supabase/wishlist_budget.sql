-- Kairos wishlist + budget: run once in Supabase → SQL Editor (after schema.sql and vision.sql).

-- Wishlist: things to buy, saved from a link.
create table if not exists public.wishlist_items (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  url         text not null,
  title       text not null default '',
  image_url   text,                          -- the shop's picture, or a photo in the "vision" bucket
  price       numeric(12, 2),
  status      text not null default 'want' check (status in ('want', 'bought', 'dropped')),
  created_at  bigint not null,
  updated_at  bigint not null
);

-- Budget limits: one amount per day / week / month / year.
create table if not exists public.budgets (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  period      text not null check (period in ('day', 'week', 'month', 'year')),
  ends_at     bigint not null,               -- ms; when that day / week / month / year ends
  amount      numeric(12, 2) not null check (amount >= 0),
  unique (user_id, period, ends_at)
);

-- Money: what was spent (day set), and what is planned for a period (planned = true).
create table if not exists public.budget_entries (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  amount      numeric(12, 2) not null check (amount >= 0),
  note        text not null default '',
  day         text,                          -- YYYY-MM-DD it was spent; null = planned, not paid yet
  planned     boolean not null default false,
  period      text check (period in ('day', 'week', 'month', 'year')), -- for planned items
  ends_at     bigint,                        -- for planned items
  created_at  bigint not null
);

do $$
declare t text;
begin
  foreach t in array array['wishlist_items', 'budgets', 'budget_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Own rows" on public.%I', t);
    execute format(
      'create policy "Own rows" on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t
    );
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
