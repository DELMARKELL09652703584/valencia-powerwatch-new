-- READ ONLY: counts and foreign-key names only; no data is modified.
with table_counts as (
  select c.relname as table_name,
    (xpath('//row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint as row_count
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p')
), foreign_keys as (
  select conrelid::regclass::text as source_table, confrelid::regclass::text as target_table,
    conname as constraint_name, pg_get_constraintdef(oid) as definition
  from pg_constraint where contype = 'f'
    and (conrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
      or confrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace))
), bucket_counts as (
  select bucket_id, count(*) as objects from storage.objects group by bucket_id
)
select 'public_table_counts' as section, coalesce(jsonb_object_agg(table_name, row_count), '{}'::jsonb) as details from table_counts
union all
select 'auth_user_count', jsonb_build_object('count', count(*)) from auth.users
union all
select 'database_version', jsonb_build_object('server_version', current_setting('server_version'))
union all
select 'storage_objects_by_bucket', coalesce(jsonb_object_agg(bucket_id, objects), '{}'::jsonb) from bucket_counts
union all
select 'public_foreign_keys', coalesce(jsonb_agg(to_jsonb(foreign_keys)), '[]'::jsonb) from foreign_keys;
