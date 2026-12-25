-- Apply after repair_progress_updates.sql. Only approved advisories enter the public feed.
begin;
create table if not exists public.incident_drafts (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  event_key text not null,
  stage text not null,
  barangay text not null,
  reference text not null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.users(id) on delete set null,
  announcement_id uuid references public.announcements(id) on delete set null,
  unique(report_id,event_key)
);
alter table public.incident_drafts enable row level security;
revoke all on public.incident_drafts from public,anon,authenticated;
grant select on public.incident_drafts to authenticated;
drop policy if exists review_drafts on public.incident_drafts;
create policy review_drafts on public.incident_drafts for select to authenticated using(public.is_admin());

create or replace function public.prepare_incident_draft() returns trigger
language plpgsql security definer set search_path=public as $$
declare r public.reports; event text; key text;
begin
  if tg_table_name='reports' then
    r:=new;
    if r.is_demo or r.is_duplicate or r.status='rejected' then
      update public.incident_drafts set reviewed_at=now() where report_id=r.id and reviewed_at is null;
      return new;
    end if;
    if old.status<>new.status and new.status in ('verified','resolved') then event:=new.status;
    elsif new.status='verified' and coalesce(old.assigned_team_id,old.assigned_staff_id) is null
      and coalesce(new.assigned_team_id,new.assigned_staff_id) is not null then event:='dispatched';
    end if;
  else
    select * into r from public.reports where id=new.report_id;
    if tg_table_name='report_arrivals' then event:='arrived';
    else
      -- The last completion creates a restoration draft from the report status change.
      if new.finished and (select count(*) from public.job_orders where report_id=r.id and state='assigned')=1
        then return new; end if;
      event:='progress'; key:='progress-' || new.id;
    end if;
  end if;
  if r.is_demo or r.is_duplicate or r.master_reference is not null or event is null then return new; end if;
  insert into public.incident_drafts(report_id,event_key,stage,barangay,reference)
    values(r.id,coalesce(key,event),event,r.barangay,r.reference) on conflict do nothing;
  if not found then return new; end if;
  -- Obsolete drafts stay in the audit trail but cannot be published after a later stage.
  update public.incident_drafts set reviewed_at=now() where report_id=r.id and reviewed_at is null
    and event_key<>coalesce(key,event);
  if event in ('progress','dispatched','arrived') then
    insert into public.notifications(user_id,type,title,body,report_reference)
      select q.user_id,'report_status',case event
        when 'progress' then case u.language when 'fil' then 'May bagong ulat sa pagkukumpuni' when 'bce' then 'Adunay bag-ong balita sa pag-ayo' else 'Repair progress updated' end
        when 'arrived' then 'Response crew arrived on site' else 'Response team dispatched' end,
        q.reference || ' · ' || q.barangay,q.reference
      from public.reports q join public.users u on q.user_id=u.id
      where (q.master_reference=r.reference or (q.id=r.id and event='progress'))
        and u.is_active and coalesce(u.notification_preferences->>'reportStatusUpdates','true') <> 'false';
  end if;
  return new;
end $$;
drop trigger if exists report_advisory on public.reports;
create trigger report_advisory after update of status,assigned_team_id,assigned_staff_id,is_demo,is_duplicate on public.reports
  for each row execute function public.prepare_incident_draft();
drop trigger if exists arrival_advisory on public.report_arrivals;
create trigger arrival_advisory after insert on public.report_arrivals for each row execute function public.prepare_incident_draft();
drop trigger if exists progress_advisory on public.repair_updates;
create trigger progress_advisory after insert on public.repair_updates for each row execute function public.prepare_incident_draft();

create or replace function public.decide_advisory(p_draft uuid,p_title text,p_body text,p_publish boolean)
returns public.announcements language plpgsql security definer set search_path=public as $$
declare d public.incident_drafts; a public.announcements;
begin
  if not public.is_admin() then raise exception 'Active admin required'; end if;
  perform 1 from public.reports where id=(select report_id from public.incident_drafts where id=p_draft)
    and not is_demo and not is_duplicate and master_reference is null and status in ('verified','resolved') for update;
  if not found then raise exception 'Incident unavailable'; end if;
  select * into d from public.incident_drafts where id=p_draft and reviewed_at is null for update;
  if not found then raise exception 'Draft expired'; end if;
  if p_publish then
    if nullif(trim(p_title),'') is null or nullif(trim(p_body),'') is null then raise exception 'Content required'; end if;
    insert into public.announcements(title,body,barangay,category)
      values(trim(p_title),trim(p_body),d.barangay,case when d.stage='resolved' then 'restoration' else 'advisory' end)
      returning * into a;
  end if;
  update public.incident_drafts set reviewed_at=now(), reviewed_by=auth.uid(),announcement_id=a.id where id=d.id;
  return a;
end $$;
revoke all on function public.decide_advisory(uuid,text,text,boolean) from public,anon;
grant execute on function public.decide_advisory(uuid,text,text,boolean) to authenticated;

-- Comma-separated directory names preserve existing single-area and citywide records.
create or replace function public.matches_alert_area(areas text,address text) returns boolean
language sql immutable as $$
  select nullif(trim(areas),'') is null or exists(select 1 from unnest(string_to_array(areas,',')) a
    where nullif(trim(a),'') is not null and lower(trim(a))=lower(trim(address)));
$$;
alter table public.notifications add column if not exists schedule_id uuid;
alter table public.alert_deliveries add column if not exists schedule_id uuid;
alter table public.alert_deliveries add column if not exists managed_relay boolean not null default false;

-- Isolate subscriber emails and obtain liaison contacts on the server.
create or replace function public.queue_advisory_relays(p_event text,p_areas text,p_title text,p_body text,p_schedule uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  insert into public.alert_deliveries(event_type,channel,recipient_contact,recipient_label,barangay,title,body,managed_relay,schedule_id)
    select distinct on (b.contact_number) p_event,'sms',b.contact_number,b.captain,b.name,p_title,p_body,true,p_schedule
    from public.barangays b where public.matches_alert_area(p_areas,b.name)
      and nullif(trim(b.contact_number),'') is not null and b.contact_number <> '+63 917 000 0000'
    order by b.contact_number,b.name;
  insert into public.alert_deliveries(event_type,channel,recipient_user_id,recipient_contact,barangay,title,body,managed_relay,schedule_id)
    select p_event,'email',u.id,a.email,p_areas,p_title,p_body,true,p_schedule
    from public.users u join auth.users a on u.id=a.id
    where u.role='resident' and u.is_active and nullif(trim(a.email),'') is not null
      and public.matches_alert_area(p_areas,u.address)
      and coalesce(u.notification_preferences->>'outageAlerts','true')<>'false'
      and coalesce(u.notification_preferences->>'emailAlerts','true')<>'false';
end $$;
revoke all on function public.queue_advisory_relays(text,text,text,text,uuid) from public,anon,authenticated;

create or replace function public.notify_residents_on_announcement() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if new.is_demo or new.title ~* '^\s*(\[(demo|sample)\]|(demo|sample):)' or new.category='general'
    or (tg_op='UPDATE' and new is not distinct from old) then return new; end if;
  insert into public.notifications(user_id,type,title,body)
    select u.id,'announcement',case new.category
        when 'restoration' then 'Power restoration update: '
        when 'maintenance' then 'Scheduled outage notice: '
        else 'Emergency outage advisory: ' end || new.title,
      coalesce('Brgy. ' || nullif(trim(new.barangay),'') || ' — ','') || new.body
    from public.users u where u.is_active and u.role='resident'
      and coalesce(u.notification_preferences->>'outageAlerts','true')<>'false'
      and public.matches_alert_area(new.barangay,u.address);
  perform public.queue_advisory_relays(case when new.category='maintenance' then 'scheduled_advisory' else 'emergency_advisory' end,
    new.barangay,new.title,new.body,null);
  return new;
end $$;
drop trigger if exists announcements_notify_residents on public.announcements;
create trigger announcements_notify_residents after insert or update of title,body,barangay,category on public.announcements
  for each row execute function public.notify_residents_on_announcement();

-- Manila-local publication and timed notices. Replacing a schedule invalidates outstanding reminders.
create table if not exists public.schedule_reminders (
  schedule_id uuid references public.schedules(id) on delete cascade,
  hours_before integer not null,
  due_at timestamptz not null,
  starts_at timestamptz not null,
  sent_at timestamptz,
  primary key(schedule_id,hours_before)
);
alter table public.schedule_reminders enable row level security;
revoke all on public.schedule_reminders from public,anon,authenticated;
create or replace function public.send_schedule_notice(s public.schedules, hours_before int) returns void
language sql security definer set search_path=public as $$
  insert into public.notifications(user_id,type,title,body,schedule_id)
  select u.id,'schedule',s.title,
    coalesce(nullif(s.barangay,''),'Valencia City') || ' · ' || s.date || ' · ' || s.start_time || '–' || s.end_time || ' PHT'
      || case when hours_before>0 then ' · ' || hours_before || ' h' else '' end,s.id
  from public.users u where u.is_active and u.role='resident' and not s.is_demo
    and public.matches_alert_area(s.barangay,u.address)
    and case when hours_before=0 then coalesce(u.notification_preferences->>'outageAlerts','true')<>'false'
      else u.notification_preferences->>'scheduledReminders'='true' end;
$$;
revoke all on function public.send_schedule_notice(public.schedules,int) from public,anon,authenticated;

create or replace function public.queue_schedule_notices() returns trigger
language plpgsql security definer set search_path=public as $$
declare starts timestamptz;
begin
  if tg_op='UPDATE' and new is not distinct from old then return new; end if;
  if tg_op<>'INSERT' then
    update public.alert_deliveries set status='skipped',provider_message='Schedule changed'
      where schedule_id=old.id and status='queued';
    if tg_op='DELETE' then return old; end if;
  end if;
  delete from public.schedule_reminders where schedule_id=new.id;
  if new.status<>'published' or new.is_demo or new.title ~* '^\s*(\[(demo|sample)\]|(demo|sample):)' then return new; end if;
  starts:=(new.date+new.start_time::time) at time zone 'Asia/Manila';
  perform public.send_schedule_notice(new,0);
  perform public.queue_advisory_relays('scheduled_advisory',new.barangay,new.title,
    new.date||' · '||new.start_time||'–'||new.end_time||' PHT · '||coalesce(new.description,new.type),new.id);
  insert into public.schedule_reminders(schedule_id,hours_before,due_at,starts_at)
    select new.id,h,starts-make_interval(hours=>h),starts from (values (24),(1)) x(h)
    where starts-make_interval(hours=>h)>now();
  return new;
end $$;
drop trigger if exists schedule_notices on public.schedules;
create trigger schedule_notices after insert or update or delete on public.schedules for each row execute function public.queue_schedule_notices();

-- Include upcoming windows already published before installation. Do not
-- re-announce them, or reset reminders already sent on a previous run.
with upcoming as (
  select s.id, case when trim(s.start_time) ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
    then (s.date+s.start_time::time) at time zone 'Asia/Manila' end as starts
  from public.schedules s where s.status='published' and not s.is_demo and s.title !~* '^\s*(\[(demo|sample)\]|(demo|sample):)'
)
insert into public.schedule_reminders(schedule_id,hours_before,due_at,starts_at)
  select id,h,starts-make_interval(hours=>h),starts from upcoming cross join (values (24),(1)) x(h)
  where starts-make_interval(hours=>h)>now()
  on conflict do nothing;

create or replace function public.run_powerwatch_reminders() returns void
language plpgsql security definer set search_path=public as $$
declare item record; s public.schedules;
begin
  for item in select * from public.schedule_reminders where sent_at is null and due_at<=now() for update skip locked loop
    select * into s from public.schedules where id=item.schedule_id and status='published' and not is_demo;
    if found and item.starts_at>now() and (item.hours_before=1 or item.starts_at>now()+interval '1 hour')
      then perform public.send_schedule_notice(s,item.hours_before); end if;
    update public.schedule_reminders set sent_at=now() where schedule_id=item.schedule_id and hours_before=item.hours_before;
  end loop;
end $$;
revoke all on function public.run_powerwatch_reminders() from public,anon,authenticated;
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('powerwatch-reminders','* * * * *','select public.run_powerwatch_reminders()');
  end if;
end $$;

-- An optional server worker can deliver the same notifications to closed PWAs.
alter table public.alert_deliveries add column if not exists leased_until timestamptz;
grant select, update(is_active,updated_at) on public.push_subscriptions to service_role;
grant select(id,leased_until), update(status,provider_message,leased_until) on public.alert_deliveries to service_role;
create unique index if not exists push_notice_once on public.alert_deliveries(notification_id)
  where notification_id is not null and channel='pwa_push';
create or replace function public.queue_native_notice() returns trigger
language plpgsql security definer set search_path=public as $$
declare prefs jsonb;
begin
  if new.type not in ('assignment','announcement','schedule','report_status') then return new; end if;
  if new.report_reference is not null and exists(select 1 from public.reports where reference=new.report_reference and is_demo)
    then return new; end if;
  select notification_preferences into prefs from public.users where id=new.user_id and is_active;
  if not found or prefs->>'devicePushEnabled'='false'
    or (new.type='report_status' and prefs->>'reportStatusUpdates'='false')
    or (new.type='assignment' and prefs#>>'{staff,newAssignments}'='false')
    or (new.type='announcement' and prefs->>'outageAlerts'='false') then return new; end if;
  -- Schedule publication and reminder preferences were checked by send_schedule_notice.
  if exists(select 1 from public.push_subscriptions where user_id=new.user_id and mode='webpush' and is_active) then
    insert into public.alert_deliveries(notification_id,event_type,channel,recipient_user_id,title,body,report_reference,status,schedule_id)
      values(new.id,new.type,'pwa_push',new.user_id,new.title,new.body,new.report_reference,'queued',new.schedule_id) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists queue_native_notice on public.notifications;
create trigger queue_native_notice after insert on public.notifications for each row execute function public.queue_native_notice();

create or replace function public.claim_powerwatch_push() returns setof public.alert_deliveries
language plpgsql security definer set search_path=public as $$
begin
  perform public.run_powerwatch_reminders();
  update public.alert_deliveries set status='skipped',provider_message='Notification expired',leased_until=null
    where (managed_relay or (channel='pwa_push' and notification_id is not null)) and status='queued'
      and (leased_until is null or leased_until<now()) and created_at<=now()-interval '1 hour';
  return query update public.alert_deliveries set leased_until=now()+interval '2 minutes'
    where id in (select d.id from public.alert_deliveries d where d.status='queued'
      and (d.managed_relay or (d.channel='pwa_push' and d.notification_id is not null))
      and (d.leased_until is null or d.leased_until<now())
      and d.created_at>now()-interval '1 hour' order by (d.channel='pwa_push') desc,d.created_at limit 25 for update skip locked)
    returning *;
end $$;
revoke all on function public.claim_powerwatch_push() from public,anon,authenticated;
grant execute on function public.claim_powerwatch_push() to service_role;
commit;
