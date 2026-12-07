-- Valencia PowerWatch — Security Hardening, Auto-Stop Live Tracking & Demo Record Tagging
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor (after user.sql,
-- report.sql, teams.sql, report_arrivals.sql, staff_live_tracking.sql, resident_live_tracking.sql,
-- barangay.sql, announcement.sql, schedule.sql, notification.sql, system_setting.sql).
begin;

-- =============================================================================
-- 1. Mark demo / sample records cleanly so they do not mix with live defense data
-- =============================================================================
alter table public.reports add column if not exists is_demo boolean not null default false;
alter table public.schedules add column if not exists is_demo boolean not null default false;
alter table public.announcements add column if not exists is_demo boolean not null default false;
alter table public.teams add column if not exists is_demo boolean not null default false;

create index if not exists reports_is_demo_idx on public.reports (is_demo);

-- Flag existing records explicitly tagged as demo/sample (safe non-destructive backfill)
update public.reports
set is_demo = true
where is_demo = false
  and (
    reference ~* '^(DEMO|SAMPLE|TEST)-'
    or coalesce(notes, '') ~* '^\s*(\[demo\]|\[sample\]|demo:|sample:)'
  );

update public.schedules
set is_demo = true
where is_demo = false
  and (
    coalesce(title, '') ~* '^\s*(\[demo\]|\[sample\]|demo:|sample:)'
    or coalesce(description, '') ~* '^\s*(\[demo\]|\[sample\]|demo:|sample:)'
  );

update public.announcements
set is_demo = true
where is_demo = false
  and (
    coalesce(title, '') ~* '^\s*(\[demo\]|\[sample\]|demo:|sample:)'
    or coalesce(body, '') ~* '^\s*(\[demo\]|\[sample\]|demo:|sample:)'
  );

-- Prevent non-admin users from spoofing is_demo or reassigning reports via direct updates
create or replace function public.guard_report_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not coalesce((select public.is_admin()), false) then
    if tg_op = 'INSERT' then
      new.is_demo := false;
    elsif tg_op = 'UPDATE' then
      new.is_demo := old.is_demo;
      new.user_id := old.user_id;
      new.assigned_staff_id := old.assigned_staff_id;
      new.assigned_team_id := old.assigned_team_id;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reports_guard_sensitive_fields on public.reports;
create trigger reports_guard_sensitive_fields
  before insert or update on public.reports
  for each row execute function public.guard_report_sensitive_fields();

-- Admin RPC to mark/unmark demo records during capstone defense prep
create or replace function public.set_report_demo_flag(p_report_id text, p_is_demo boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.users
    where id = auth.uid() and role = 'admin' and is_active
  ) then
    raise exception 'Only active administrators can mark demo records.';
  end if;

  update public.reports
  set is_demo = coalesce(p_is_demo, false),
      updated_at = now()
  where id::text = p_report_id or reference = p_report_id;

  if not found then
    raise exception 'Report not found.';
  end if;
end;
$$;

revoke all on function public.set_report_demo_flag(text, boolean) from public, anon, authenticated;
grant execute on function public.set_report_demo_flag(text, boolean) to authenticated;

-- =============================================================================
-- 2. Harden public.public_outage_map (outage details ONLY, zero PII)
-- =============================================================================
-- Exposes ONLY anonymized outage metadata and neighborhood-level (~110m rounded)
-- coordinates plus derived workflow stage. Never exposes user_id, reporter name,
-- phone, email, street landmark, pinned_location, notes, photos, staff_remarks,
-- assigned_staff_id, assigned_team_id, or internal report UUID.
drop view if exists public.public_outage_map;
create view public.public_outage_map
with (security_barrier = true) as
select
  r.reference,
  r.barangay,
  r.outage_type,
  r.status,
  case
    when r.status = 'resolved' then 'resolved'
    when r.status = 'verified' and exists (
      select 1 from public.report_arrivals ra where ra.report_id = r.id
    ) then 'arrived'
    when r.status = 'verified' and (r.assigned_staff_id is not null or r.assigned_team_id is not null) then 'dispatched'
    when r.status = 'verified' then 'verified'
    else 'submitted'
  end as stage,
  r.priority,
  r.is_demo,
  case
    when r.latitude is not null and r.longitude is not null
      then round(r.latitude::numeric, 3)::double precision
    else null
  end as latitude,
  case
    when r.latitude is not null and r.longitude is not null
      then round(r.longitude::numeric, 3)::double precision
    else null
  end as longitude,
  r.created_at,
  r.updated_at,
  r.resolved_at
from public.reports r
where r.status <> 'rejected';

revoke all on public.public_outage_map from public, anon, authenticated;
grant select on public.public_outage_map to anon, authenticated;

-- =============================================================================
-- 3. Lock down base tables & column grants (RLS + least privilege)
-- =============================================================================
-- Base reports table: zero anon access, explicit safe update column list (excludes is_demo)
revoke all on public.reports from public, anon;
revoke update on public.reports from authenticated;
grant update (status, assigned_staff_id, assigned_team_id, resolved_by_staff_id, photos, staff_remarks, restoration_eta, resolved_at, updated_at) on public.reports to authenticated;

-- Users table: zero anon access
revoke all on public.users from public, anon;

-- Field teams: restrict direct SELECT to active admins and active staff only
-- (prevents residents from reading crew contact numbers, plates, or unshared GPS)
create or replace function public.is_staff_or_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.users
    where id = (select auth.uid())
      and role in ('admin', 'staff')
      and is_active
  );
$$;

revoke all on function public.is_staff_or_admin() from public, anon, authenticated;
grant execute on function public.is_staff_or_admin() to authenticated;

revoke all on public.teams from public, anon;
drop policy if exists "Authenticated users can view teams" on public.teams;
drop policy if exists "Admins and active staff can view teams" on public.teams;
create policy "Admins and active staff can view teams"
  on public.teams
  for select
  to authenticated
  using ((select public.is_admin()) or (select public.is_staff_or_admin()));

-- Barangays liaison directory: protect captain names and mobile numbers from ordinary residents
revoke all on public.barangays from public, anon;
drop policy if exists "Authenticated users can read barangays" on public.barangays;
drop policy if exists "Admins and active staff can read barangays" on public.barangays;
create policy "Admins and active staff can read barangays"
  on public.barangays
  for select
  to authenticated
  using ((select public.is_admin()) or (select public.is_staff_or_admin()));

-- Notifications: regular users may ONLY mark read_at on their own notifications
revoke all on public.notifications from public, anon;
revoke insert, update, delete on public.notifications from authenticated;
grant select, insert, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
drop policy if exists "Users can mark own notifications read" on public.notifications;
create policy "Users can mark own notifications read"
  on public.notifications
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Feedback, audit logs, report_arrivals, live tracking: zero anon privileges
revoke all on public.feedback from public, anon;
revoke all on public.audit_logs from public, anon;
revoke all on public.report_arrivals from public, anon;
revoke all on public.staff_live_locations from public, anon, authenticated;

-- System settings: public/anon sees only safe public display settings, not internal settings
drop policy if exists "Anyone can read system settings" on public.system_settings;
drop policy if exists "Public can read public system settings" on public.system_settings;
create policy "Public can read public system settings"
  on public.system_settings
  for select
  using (
    (select public.is_admin())
    or key in (
      'app_name',
      'support_email',
      'support_phone',
      'emergency_notice',
      'maintenance_message',
      'maintenance_mode'
    )
  );

-- =============================================================================
-- 4. Server-side guarantee: stop live location sharing when job closes
-- =============================================================================
create or replace function public.clear_live_location_on_report_close()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status in ('resolved', 'rejected') and old.status is distinct from new.status then
    delete from public.staff_live_locations where report_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists reports_clear_live_location_on_close on public.reports;
create trigger reports_clear_live_location_on_close
  after update of status on public.reports
  for each row execute function public.clear_live_location_on_report_close();

commit;
