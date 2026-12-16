-- Valencia PowerWatch — Phone Push Subscriptions, Proximity & Dispatch Alerts, & Liaison Alert Deliveries
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor (after user.sql, report.sql,
-- teams.sql, barangay.sql, announcement.sql, notification.sql, report_arrivals.sql, staff_live_tracking.sql).
begin;

-- =============================================================================
-- 1. Device Web Push Subscriptions (per authenticated Resident or Staff device)
-- =============================================================================
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null default '',
  auth text not null default '',
  mode text not null default 'webpush' check (mode in ('webpush', 'local_pwa')),
  user_agent text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_active_idx
  on public.push_subscriptions (user_id, is_active);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Admins can view active push subscriptions" on public.push_subscriptions;
create policy "Admins can view active push subscriptions"
  on public.push_subscriptions
  for select
  to authenticated
  using ((select public.is_admin()));

-- =============================================================================
-- 2. Alert Delivery Log (Phone Push, SMS, Email — Admin-only visibility)
-- =============================================================================
create table if not exists public.alert_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid references public.notifications(id) on delete set null,
  event_type text not null,
  channel text not null check (channel in ('pwa_push', 'sms', 'email')),
  recipient_user_id uuid references auth.users(id) on delete set null,
  recipient_label text,
  recipient_contact text,
  barangay text,
  report_reference text,
  title text not null,
  body text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'skipped', 'failed')),
  provider_message text,
  created_at timestamptz not null default now()
);

create index if not exists alert_deliveries_created_idx
  on public.alert_deliveries (created_at desc);

alter table public.alert_deliveries enable row level security;
revoke all on public.alert_deliveries from public, anon, authenticated;
grant select, insert, update on public.alert_deliveries to authenticated;

drop policy if exists "Admins can manage alert deliveries" on public.alert_deliveries;
create policy "Admins can manage alert deliveries"
  on public.alert_deliveries
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- =============================================================================
-- 3. Automatic Triggers: Dispatch, Team Proximity, Arrival & Emergency Advisory
-- =============================================================================

-- 3a. Notify direct staff + all team members + resident + barangay captain log on dispatch
create or replace function public.notify_staff_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_staff_id uuid;
  v_team_name text;
  v_captain text;
  v_captain_phone text;
  v_had_assignee boolean := old.assigned_staff_id is not null or old.assigned_team_id is not null;
  v_has_assignee boolean := new.assigned_staff_id is not null or new.assigned_team_id is not null;
begin
  if (old.assigned_staff_id is distinct from new.assigned_staff_id)
     or (old.assigned_team_id is distinct from new.assigned_team_id) then

    for v_staff_id in
      select distinct u.id
      from public.users u
      where u.role = 'staff'
        and u.is_active
        and coalesce((u.notification_preferences->'staff'->>'newAssignments')::boolean, true)
        and (
          u.id = new.assigned_staff_id
          or (new.assigned_team_id is not null and u.team_id = new.assigned_team_id)
        )
    loop
      insert into public.notifications (user_id, type, title, body, report_reference)
      values (
        v_staff_id,
        'assignment',
        'New job dispatched: ' || new.reference,
        'Brgy. ' || new.barangay || ' — ' || new.outage_type || ' (' || coalesce(new.priority, 'medium') || ' priority)',
        new.reference
      );
    end loop;

    if v_has_assignee and not v_had_assignee then
      select name into v_team_name from public.teams where id = new.assigned_team_id;

      if coalesce((
        select (u.notification_preferences->>'reportStatusUpdates')::boolean
        from public.users u where u.id = new.user_id
      ), true) then
        insert into public.notifications (user_id, type, title, body, report_reference)
        values (
          new.user_id,
          'report_status',
          'Response team dispatched',
          new.reference || coalesce(' (' || v_team_name || ')', '') || ' has been dispatched to Brgy. ' || new.barangay || '.',
          new.reference
        );
      end if;

      select captain, contact_number
        into v_captain, v_captain_phone
      from public.barangays
      where lower(trim(name)) = lower(trim(new.barangay))
      limit 1;

      if v_captain_phone is not null then
        insert into public.alert_deliveries (
          event_type, channel, recipient_label, recipient_contact, barangay, report_reference, title, body, status
        )
        values (
          'dispatch',
          'sms',
          'Brgy. Liaison: ' || coalesce(v_captain, 'Barangay Council'),
          v_captain_phone,
          new.barangay,
          new.reference,
          'Response team dispatched to Brgy. ' || new.barangay,
          new.reference || coalesce(' (' || v_team_name || ')', '') || ' responding to ' || new.outage_type || '.',
          'queued'
        );
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists reports_notify_staff_assignment on public.reports;
create trigger reports_notify_staff_assignment
  after update of assigned_staff_id, assigned_team_id on public.reports
  for each row execute function public.notify_staff_assignment();

-- 3b. Notify resident when field crew confirms arrival on site
create or replace function public.notify_resident_on_arrival()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report public.reports%rowtype;
begin
  select * into v_report from public.reports where id = new.report_id;
  if not found then
    return new;
  end if;

  if coalesce((
    select (u.notification_preferences->>'reportStatusUpdates')::boolean
    from public.users u where u.id = v_report.user_id
  ), true) then
    if not exists (
      select 1 from public.notifications
      where user_id = v_report.user_id
        and report_reference = v_report.reference
        and title = 'Response crew arrived on site'
    ) then
      insert into public.notifications (user_id, type, title, body, report_reference)
      values (
        v_report.user_id,
        'report_status',
        'Response crew arrived on site',
        v_report.reference || ' — field crew is now at your reported location in Brgy. ' || v_report.barangay || '.',
        v_report.reference
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists report_arrivals_notify_resident on public.report_arrivals;
create trigger report_arrivals_notify_resident
  after insert on public.report_arrivals
  for each row execute function public.notify_resident_on_arrival();

-- 3c. Notify resident once when live crew GPS approaches within 500 m ("Duol na ang team")
create or replace function public.notify_resident_crew_nearby()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report public.reports%rowtype;
  v_distance double precision;
begin
  select * into v_report
  from public.reports
  where id = new.report_id
    and status = 'verified';

  if not found or v_report.latitude is null or v_report.longitude is null then
    return new;
  end if;

  v_distance := 2 * 6371000 * asin(sqrt(least(1.0,
    power(sin(radians((v_report.latitude - new.latitude) / 2)), 2)
    + cos(radians(new.latitude)) * cos(radians(v_report.latitude))
      * power(sin(radians((v_report.longitude - new.longitude) / 2)), 2)
  )));

  if v_distance <= 500 and coalesce((
    select (u.notification_preferences->>'reportStatusUpdates')::boolean
    from public.users u where u.id = v_report.user_id
  ), true) then
    if not exists (
      select 1 from public.notifications
      where user_id = v_report.user_id
        and report_reference = v_report.reference
        and title in ('Response crew is nearby', 'Response crew arrived on site')
    ) then
      insert into public.notifications (user_id, type, title, body, report_reference)
      values (
        v_report.user_id,
        'report_status',
        'Response crew is nearby',
        'Field crew is within ' || greatest(10, round(v_distance))::text || ' m of ' || v_report.reference || ' in Brgy. ' || v_report.barangay || '.',
        v_report.reference
      );
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists staff_live_locations_notify_nearby on public.staff_live_locations;
create trigger staff_live_locations_notify_nearby
  after insert or update of latitude, longitude on public.staff_live_locations
  for each row execute function public.notify_resident_crew_nearby();

-- 3d. Notify matching active residents (+ log Barangay Captain alert) on emergency/scheduled advisories
create or replace function public.notify_residents_on_announcement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_resident record;
  v_captain text;
  v_captain_phone text;
  v_is_demo boolean := coalesce(to_jsonb(new)->>'is_demo', 'false') = 'true';
begin
  if v_is_demo then
    return new;
  end if;

  if new.category in ('advisory', 'maintenance', 'restoration') then
    for v_resident in
      select u.id
      from public.users u
      where u.role = 'resident'
        and u.is_active
        and coalesce((u.notification_preferences->>'outageAlerts')::boolean, true)
        and (
          new.barangay is null
          or trim(new.barangay) = ''
          or lower(trim(coalesce(u.address, ''))) = lower(trim(new.barangay))
        )
    loop
      insert into public.notifications (user_id, type, title, body)
      values (
        v_resident.id,
        'announcement',
        case new.category
          when 'restoration' then 'Power restoration update: ' || new.title
          when 'maintenance' then 'Scheduled outage notice: ' || new.title
          else 'Emergency outage advisory: ' || new.title
        end,
        coalesce('Brgy. ' || nullif(trim(new.barangay), '') || ' — ', '') || new.body
      );
    end loop;

    if new.barangay is not null and trim(new.barangay) <> '' then
      select captain, contact_number
        into v_captain, v_captain_phone
      from public.barangays
      where lower(trim(name)) = lower(trim(new.barangay))
      limit 1;

      if v_captain_phone is not null then
        insert into public.alert_deliveries (
          event_type, channel, recipient_label, recipient_contact, barangay, title, body, status
        )
        values (
          'emergency_advisory',
          'sms',
          'Brgy. Liaison: ' || coalesce(v_captain, 'Barangay Council'),
          v_captain_phone,
          new.barangay,
          new.title,
          new.body,
          'queued'
        );
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists announcements_notify_residents on public.announcements;
create trigger announcements_notify_residents
  after insert on public.announcements
  for each row execute function public.notify_residents_on_announcement();

-- Enable Supabase Realtime delivery on public.notifications when supported
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.notifications;
    exception
      when duplicate_object then null;
      when insufficient_privilege then null;
    end;
  end if;
end $$;

commit;
