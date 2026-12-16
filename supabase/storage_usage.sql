-- Kairos storage check: run this once in Supabase → SQL Editor.
-- Lets the app see how full the project is, so it can warn you before you run out.
-- It only returns two totals (database size and file storage size), never anyone's data.

create or replace function public.kairos_usage()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'db_bytes', pg_database_size(current_database()),
    'storage_bytes', coalesce(
      (select sum((o.metadata ->> 'size')::bigint) from storage.objects o),
      0
    )
  );
$$;

revoke all on function public.kairos_usage() from public, anon;
grant execute on function public.kairos_usage() to authenticated;
