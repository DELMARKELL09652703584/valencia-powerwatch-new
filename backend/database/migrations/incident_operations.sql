-- Apply after automated_outage_alerts.sql. Only approved roles see the packet or review history.
begin;
alter table public.reports add column if not exists issue_tags text[] not null default '{}';
grant insert(issue_tags) on public.reports to authenticated;
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.reports'::regclass and conname='report_symptoms') then
    alter table public.reports add constraint report_symptoms check (cardinality(issue_tags)<=6 and
      issue_tags <@ array['no-power','flickering','low-voltage','sparks','fallen-wire','noise']);
  end if;
end $$;

create table if not exists public.resident_reviews (
  id uuid primary key default gen_random_uuid(),
  resident_id uuid not null references public.users(id) on delete cascade,
  flagged boolean not null,
  reason text not null check(length(trim(reason)) between 1 and 500),
  reviewer uuid default auth.uid() references public.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists resident_review_latest on public.resident_reviews(resident_id,created_at desc);
alter table public.resident_reviews enable row level security;
revoke all on public.resident_reviews from public, anon, authenticated;
grant select,insert(resident_id,flagged,reason) on public.resident_reviews to authenticated;
drop policy if exists admin_resident_review on public.resident_reviews;
create policy admin_resident_review on public.resident_reviews for all to authenticated using(public.is_admin())
  with check(public.is_admin() and reviewer=auth.uid() and
    exists(select 1 from public.users where id=resident_id and role='resident'));

-- A snapshot also keeps the verified location and priority stable through crew changes.
create table if not exists public.dispatch_packets(
  report_id uuid primary key references public.reports(id) on delete cascade,
  area text not null, location text, latitude double precision, longitude double precision,
  category text not null, severity text not null, issue_tags text[] not null,
  liaison text, liaison_phone text, prepared_at timestamptz not null default now()
);
alter table public.dispatch_packets enable row level security;
revoke all on public.dispatch_packets from public,anon,authenticated;
grant select on public.dispatch_packets to authenticated;
drop policy if exists dispatch_access on public.dispatch_packets;
create policy dispatch_access on public.dispatch_packets for select to authenticated
  using(public.is_admin() or public.my_repair_report(report_id));
create or replace function public.prepare_dispatch_packet() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into public.dispatch_packets(report_id,area,location,latitude,longitude,category,severity,issue_tags,liaison,liaison_phone)
    select r.id,coalesce(b.name,trim(r.barangay)),coalesce(nullif(trim(r.pinned_location),''),nullif(trim(r.landmark),''),trim(r.barangay)),
      r.latitude,r.longitude,lower(trim(r.outage_type)),lower(trim(coalesce(r.priority,'medium'))),r.issue_tags,b.captain,b.contact_number
    from public.reports r left join public.barangays b on lower(trim(b.name))=lower(trim(r.barangay))
    where r.id=new.report_id and r.master_reference is null
    on conflict do nothing;
  return new;
end $$;
drop trigger if exists prepare_packet on public.job_orders;
create trigger prepare_packet after insert on public.job_orders for each row execute function public.prepare_dispatch_packet();
insert into public.dispatch_packets(report_id,area,location,latitude,longitude,category,severity,issue_tags,liaison,liaison_phone)
  select r.id,coalesce(b.name,trim(r.barangay)),coalesce(nullif(trim(r.pinned_location),''),nullif(trim(r.landmark),''),trim(r.barangay)),
    r.latitude,r.longitude,lower(trim(r.outage_type)),lower(trim(coalesce(r.priority,'medium'))),r.issue_tags,b.captain,b.contact_number
  from public.reports r left join public.barangays b on lower(trim(b.name))=lower(trim(r.barangay))
  where r.master_reference is null and r.status='verified' and exists(select 1 from public.job_orders where report_id=r.id)
  on conflict do nothing;

-- Owners of linked reports see shared repair activity without crew identities,
-- private liaison details, other residents' notes or other residents' uploads.
create or replace function public.resident_repair_activity(p_reference text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare root uuid;
begin
  select r.id into root from public.reports own
    join public.users u on u.id=own.user_id and u.role='resident' and u.is_active
    join public.reports r on r.reference=coalesce(own.master_reference,own.reference) and r.is_demo=own.is_demo
    where own.reference=p_reference and own.user_id=auth.uid() and r.status in ('verified','resolved');
  if root is null then return null; end if;
  return jsonb_build_object(
    'orders',coalesce((select jsonb_agg(jsonb_build_object('id',j.id,'order_number',j.order_number,'state',j.state,
      'starts_at',j.starts_at,'ends_at',j.ends_at) order by j.order_number)
      from public.job_orders j where j.report_id=root and j.state in ('assigned','completed')), '[]'::jsonb),
    'updates',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'order_id',a.order_id,'finished',a.finished,
      'remarks',a.remarks,'eta',a.eta,'created_at',a.created_at,'evidence',
      coalesce((select jsonb_agg(jsonb_build_object('kind',f->>'kind','path',f->>'path')) from jsonb_array_elements(a.evidence) f),'[]'::jsonb))
      order by a.created_at desc) from public.repair_updates a where a.report_id=root),'[]'::jsonb)
  );
end $$;
revoke all on function public.resident_repair_activity(text) from public,anon;
grant execute on function public.resident_repair_activity(text) to authenticated;

create or replace function public.can_view_repair_file(p_name text) returns boolean
language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.reports own
    join public.users u on u.id=own.user_id and u.role='resident' and u.is_active
    join public.reports r on r.reference=coalesce(own.master_reference,own.reference) and r.is_demo=own.is_demo
    join public.repair_updates a on a.report_id=r.id
    where own.user_id=auth.uid() and r.status in ('verified','resolved')
    and a.evidence @> jsonb_build_array(jsonb_build_object('path',p_name)));
$$;
revoke all on function public.can_view_repair_file(text) from public,anon;
grant execute on function public.can_view_repair_file(text) to authenticated;
drop policy if exists resident_repair_files on storage.objects;
create policy resident_repair_files on storage.objects for select to authenticated
  using(bucket_id='report-evidence' and public.can_view_repair_file(name));

-- Realtime clients subscribe to their own reference only. No extra PII in the public map.
create or replace function public.refresh_incident_followers() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  update public.reports set updated_at=now() where master_reference=new.reference and status='verified';
  return new;
end $$;
drop trigger if exists repair_followers on public.reports;
create trigger repair_followers after update of photos,staff_remarks,restoration_eta on public.reports
  for each row when (new.master_reference is null and new.status='verified') execute function public.refresh_incident_followers();
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='reports') then
    alter publication supabase_realtime add table public.reports;
  end if;
end $$;

-- Public text is generated only from a known directory entry and a fixed stage.
insert into public.system_settings(key,value,description) values
  ('auto_publish_incidents','true','Publish area and repair stage on verified incidents') on conflict(key) do nothing;
create or replace function public.publish_incident_stage() returns trigger
language plpgsql security definer set search_path=public as $$
declare area text; message text; published uuid;
begin
  if not exists(select 1 from public.system_settings where key='auto_publish_incidents' and value='true') then return new; end if;
  select b.name into area from public.reports r join public.barangays b on lower(trim(b.name))=lower(trim(r.barangay))
    where r.id=new.report_id and not r.is_demo and not r.is_duplicate and r.master_reference is null
      and r.status in ('verified','resolved') and coalesce(r.notes,'') !~* '^\s*(\[(demo|sample)\]|(demo|sample):)';
  if area is null then return new; end if;
  message:=case new.stage when 'verified' then 'A power interruption has been verified in '
    when 'dispatched' then 'A repair crew has been dispatched to '
    when 'arrived' then 'A repair crew has arrived in '
    when 'progress' then 'Repair work is ongoing in '
    when 'resolved' then 'The crew has reported power restoration in ' end;
  if message is null then return new; end if;
  insert into public.announcements(title,body,barangay,category)
    values('Power update for Brgy. '||area,message||'Brgy. '||area||'.',area,
      case when new.stage='resolved' then 'restoration' else 'advisory' end) returning id into published;
  update public.incident_drafts set announcement_id=published,reviewed_at=now() where id=new.id;
  return new;
end $$;
drop trigger if exists auto_publish_stage on public.incident_drafts;
create trigger auto_publish_stage after insert on public.incident_drafts for each row
  when (new.reviewed_at is null) execute function public.publish_incident_stage();
commit;
