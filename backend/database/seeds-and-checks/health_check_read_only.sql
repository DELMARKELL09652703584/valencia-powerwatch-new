-- READ ONLY: Valencia PowerWatch database health check.
-- Results contain schema information and counts, not personal record values.
-- REVIEW means inspect further, not necessarily an error. Nothing is changed.
with expected_tables(name) as (
  values ('users'), ('reports'), ('announcements'), ('notifications'),
    ('feedback'), ('audit_logs'), ('barangays'), ('schedules'), ('teams'),
    ('report_arrivals'), ('report_categories'), ('role_permissions'),
    ('system_settings'), ('staff_provisioning'), ('staff_live_locations')
),
expected_columns(table_name, column_name) as (
  values ('users','id'), ('users','email'), ('users','full_name'),
    ('users','role'), ('users','contact_number'), ('users','address'),
    ('users','is_active'), ('users','team_id'),
    ('reports','id'), ('reports','reference'), ('reports','user_id'),
    ('reports','status'), ('reports','outage_type'), ('reports','barangay'),
    ('reports','latitude'), ('reports','longitude'), ('reports','photos'),
    ('reports','assigned_staff_id'), ('reports','assigned_team_id'),
    ('audit_logs','actor_id'), ('audit_logs','actor_email'),
    ('audit_logs','action'), ('audit_logs','entity_type'),
    ('report_arrivals','report_id'), ('report_arrivals','staff_id')
),
public_tables as (
  select c.oid, c.relname as name, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
),
columns_with_counts as (
  select t.name as table_name, a.attname as column_name,
    format_type(a.atttypid, a.atttypmod) as data_type,
    not a.attnotnull as nullable,
    (xpath('//row/n/text()', query_to_xml(
      format('select count(*) as n from public.%I where %I is null', t.name, a.attname),
      false, true, '')))[1]::text::bigint as null_count
  from public_tables t join pg_attribute a on a.attrelid = t.oid
  where a.attnum > 0 and not a.attisdropped
),
table_counts as (
  select name, relrowsecurity,
    (xpath('//row/n/text()', query_to_xml(
      format('select count(*) as n from public.%I', name), false, true, '')))[1]::text::bigint as rows
  from public_tables
),
dynamic_checks(check_name, required_table, required_columns, sql_text, review_when_nonzero) as (
  values
    ('auth_users_without_profiles', 'users', array['id'],
     'select count(*) as n from auth.users a left join public.users p on p.id = a.id where p.id is null', true),
    ('profiles_without_auth_users', 'users', array['id'],
     'select count(*) as n from public.users p left join auth.users a on a.id = p.id where a.id is null', true),
    ('invalid_user_roles', 'users', array['role'],
     'select count(*) as n from public.users where role is null or role not in (''admin'',''staff'',''resident'')', true),
    ('active_admins', 'users', array['role','is_active'],
     'select count(*) as n from public.users where role = ''admin'' and is_active = true', false),
    ('reports_invalid_or_incomplete_coordinates', 'reports', array['latitude','longitude'],
     'select count(*) as n from public.reports where (latitude is null) <> (longitude is null) or latitude not between -90 and 90 or longitude not between -180 and 180', true),
    ('audit_logs_without_actor_id', 'audit_logs', array['actor_id'],
     'select count(*) as n from public.audit_logs where actor_id is null', false),
    ('audit_logs_without_actor_email', 'audit_logs', array['actor_email'],
     'select count(*) as n from public.audit_logs where actor_email is null', false)
),
calculated_checks as (
  select d.*,
    case when to_regclass('public.' || d.required_table) is not null
      and (d.check_name not like '%auth_users%' or to_regclass('auth.users') is not null)
      and not exists (
        select 1 from unnest(d.required_columns) wanted(name)
        where not exists (select 1 from columns_with_counts c
          where c.table_name = d.required_table and c.column_name = wanted.name)
      )
    then (xpath('//row/n/text()', query_to_xml(d.sql_text, false, true, '')))[1]::text::bigint
    else null end as result_count
  from dynamic_checks d
),
results as (
  select 'REVIEW'::text as status, 'missing_table'::text as check_type,
    e.name::text as item, 'Expected table not found'::text as details
  from expected_tables e where not exists (select 1 from public_tables t where t.name = e.name)
  union all
  select 'REVIEW', 'missing_column', e.table_name || '.' || e.column_name, 'Expected column not found'
  from expected_columns e where not exists (select 1 from columns_with_counts c
    where c.table_name = e.table_name and c.column_name = e.column_name)
  union all
  select case when relrowsecurity then 'INFO' else 'REVIEW' end,
    'table', name, 'rows=' || rows || '; RLS=' || case when relrowsecurity then 'enabled' else 'disabled' end
  from table_counts
  union all
  select 'INFO', 'columns', table_name,
    jsonb_object_agg(column_name, jsonb_build_object('type', data_type,
      'nullable', nullable, 'null_count', null_count) order by column_name)::text
  from columns_with_counts group by table_name
  union all
  select case when result_count is null then 'REVIEW'
      when check_name = 'active_admins' and result_count = 0 then 'REVIEW'
      when review_when_nonzero and result_count > 0 then 'REVIEW'
      else 'INFO' end,
    'data_check', check_name,
    coalesce('count=' || result_count::text, 'Could not run: required table or columns missing')
  from calculated_checks
  union all
  select 'REVIEW', 'foreign_key_not_validated', conrelid::regclass::text || '.' || conname,
    'Constraint exists but older data may not have been validated'
  from pg_constraint where contype = 'f' and not convalidated
    and conrelid in (select oid from public_tables)
  union all
  select 'REVIEW', 'disabled_trigger', t.name || '.' || g.tgname,
    'User trigger is disabled; check whether this is intentional'
  from pg_trigger g join public_tables t on t.oid = g.tgrelid
  where not g.tgisinternal and g.tgenabled = 'D'
  union all
  select 'REVIEW', 'profile_sensitive_column_update', c.column_name,
    'Authenticated role can update this column; review RLS and protective triggers'
  from columns_with_counts c
  where c.table_name = 'users' and c.column_name in ('role', 'is_active')
    and case when to_regrole('authenticated') is not null
      then has_column_privilege('authenticated', 'public.users', c.column_name, 'UPDATE')
      else false end
  union all
  select 'INFO', 'policies', t.name,
    coalesce(jsonb_agg(jsonb_build_object('name', p.policyname,
      'command', p.cmd, 'roles', p.roles, 'mode', p.permissive))
      filter (where p.policyname is not null), '[]'::jsonb)::text
  from public_tables t left join pg_policies p
    on p.schemaname = 'public' and p.tablename = t.name
  group by t.name
  union all
  select 'INFO', 'foreign_keys', t.name,
    coalesce(jsonb_agg(jsonb_build_object('name', c.conname,
      'target', c.confrelid::regclass::text, 'validated', c.convalidated))
      filter (where c.oid is not null), '[]'::jsonb)::text
  from public_tables t left join pg_constraint c on c.conrelid = t.oid and c.contype = 'f'
  group by t.name
)
select status, check_type, item, details from results
order by case status when 'REVIEW' then 0 else 1 end, check_type, item;
