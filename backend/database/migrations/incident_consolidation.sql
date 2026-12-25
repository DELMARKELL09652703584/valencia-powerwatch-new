-- Apply after the existing schema, tracking, security, provisioning and sync migrations.
begin;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.users where id = auth.uid() and role = 'admin' and is_active);
$$;

-- Distinct submissions are allowed. The unique client_submission_id still protects retries.
drop trigger if exists reports_prevent_duplicate on public.reports;
drop function if exists public.prevent_duplicate_resident_report();
alter table public.reports add column if not exists master_reference text references public.reports(reference) on delete set null;
alter table public.reports add column if not exists linked_stage text;
alter table public.reports add column if not exists needs_review boolean not null default false;
alter table public.reports add column if not exists received_at timestamptz;
create index if not exists reports_master_idx on public.reports(master_reference);
create index if not exists reports_received_idx on public.reports(user_id, received_at);

create or replace function public.validate_resident_submission() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.received_at := now();
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.user_id <> auth.uid() or not exists (
    select 1 from public.users where id = auth.uid() and is_active and role = 'resident'
  ) then raise exception 'Active resident account required'; end if;
  if new.status <> 'pending' or new.assigned_team_id is not null or new.assigned_staff_id is not null
     or new.resolved_at is not null or new.resolved_by_staff_id is not null or new.staff_remarks is not null
     or new.restoration_eta is not null or new.master_reference is not null or new.linked_stage is not null
     or new.is_duplicate or jsonb_typeof(new.photos) <> 'array'
     or exists(select 1 from jsonb_array_elements(new.photos) p
               where split_part(coalesce(p->>'path',''), '/', 1) <> auth.uid()::text
               or p ?| array['uploadedBy','uploaded_by_id','uploaded_by_name','team_name'])
  then raise exception 'Invalid report metadata'; end if;
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));
  new.needs_review := (select count(*) >= 4 or count(*) filter(
      where lower(trim(barangay))=lower(trim(new.barangay)) and outage_type=new.outage_type
        and coalesce(notes,'')=coalesce(new.notes,'') and latitude is not distinct from new.latitude
        and longitude is not distinct from new.longitude
    ) >= 2 from public.reports
    where user_id = new.user_id and received_at > now() - interval '10 minutes');
  return new;
end $$;
drop trigger if exists reports_validate_submission on public.reports;
create trigger reports_validate_submission before insert on public.reports
  for each row execute function public.validate_resident_submission();

-- Limit client writes to submission inputs. Workflow fields and references are server-owned.
revoke insert on public.reports from public, anon, authenticated;
grant insert (user_id,outage_type,started_time,notes,barangay,landmark,pinned_location,pin_x,pin_y,
  pin_source,latitude,longitude,accuracy,photos,priority,client_submission_id,submitted_offline,
  ai_metadata,created_at) on public.reports to authenticated;
grant usage on sequence public.report_reference_seq to authenticated;

-- A flag alone is a review hint. Only a confirmed link means a shared response.
create or replace function public.notify_report_duplicate() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.master_reference is not null and new.master_reference is distinct from old.master_reference then
    insert into public.notifications(user_id,type,title,body,report_reference)
    select new.user_id,'report_status',case language when 'fil' then 'Naiugnay ang mga ulat' when 'bce' then 'Gisumpay ang mga report' else 'Reports linked' end,
      new.reference || ' · ' || new.master_reference,new.reference from public.users where id=new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists reports_notify_duplicate on public.reports;
create trigger reports_notify_duplicate after update of master_reference on public.reports
  for each row execute function public.notify_report_duplicate();

create or replace function public.verify_incident(p_reference text, p_related text[]) returns public.reports
language plpgsql security definer set search_path = public as $$
declare
  root public.reports;
  linked_count integer;
  stage text;
begin
  if not public.is_admin() then raise exception 'Active admin required'; end if;
  -- Deterministic lock order for concurrent reviewers.
  perform 1 from public.reports where reference = p_reference or reference = any(p_related)
    order by reference for update;
  select * into root from public.reports where reference = p_reference and status in ('pending','verified')
    and master_reference is null;
  if not found then raise exception 'Review is no longer available'; end if;
  if root.status = 'pending' then
    update public.reports set status='verified' where id=root.id returning * into root;
  end if;
  stage := case when exists(select 1 from public.report_arrivals where report_id=root.id) then 'arrived'
    when root.assigned_team_id is not null or root.assigned_staff_id is not null then 'dispatched'
    else 'verified' end;
  update public.reports r set master_reference=root.reference, is_duplicate=true, status='verified', linked_stage=stage
  where r.reference=any(p_related) and r.id<>root.id and r.status='pending' and r.master_reference is null
    and r.assigned_team_id is null and r.assigned_staff_id is null and r.is_demo=root.is_demo
    and lower(trim(r.barangay))=lower(trim(root.barangay)) and r.outage_type=root.outage_type
    and abs(extract(epoch from r.created_at-root.created_at)) <= 10800
    and (r.latitude is null or r.longitude is null or root.latitude is null or root.longitude is null or
      12742000 * asin(sqrt(least(1.0, power(sin(radians((r.latitude-root.latitude)/2)),2)
        + cos(radians(root.latitude))*cos(radians(r.latitude))*power(sin(radians((r.longitude-root.longitude)/2)),2)))) <= 300);
  get diagnostics linked_count = row_count;
  if linked_count <> coalesce(cardinality(p_related),0) then raise exception 'Refresh the incident candidates'; end if;
  return root;
end $$;
revoke all on function public.verify_incident(text,text[]) from public,anon;
grant execute on function public.verify_incident(text,text[]) to authenticated;

create or replace function public.sync_linked_reports() returns trigger
language plpgsql security definer set search_path = public as $$
declare ref text;
begin
  if tg_table_name='report_arrivals' then
    select reference into ref from public.reports where id=new.report_id;
    update public.reports set linked_stage='arrived' where master_reference=ref and status='verified'
      and linked_stage is distinct from 'arrived';
  elsif new.master_reference is null then
    if old.is_demo <> new.is_demo and exists(select 1 from public.reports where master_reference=new.reference)
      then raise exception 'Linked reports must remain in the same data set'; end if;
    if (new.status,new.assigned_team_id,new.assigned_staff_id) is not distinct from
       (old.status,old.assigned_team_id,old.assigned_staff_id) then return new; end if;
    update public.reports set status=new.status, resolved_at=new.resolved_at,
      linked_stage=case when new.status <> 'verified' then new.status
        when linked_stage='arrived' then 'arrived'
        when new.assigned_team_id is not null or new.assigned_staff_id is not null then 'dispatched'
        else 'verified' end
    where master_reference=new.reference;
  elsif new.master_reference is not null and
    (not new.is_duplicate or new.is_demo<>old.is_demo or new.assigned_team_id is not null or new.assigned_staff_id is not null
     or not exists(select 1 from public.reports where reference=new.master_reference and status=new.status))
    then raise exception 'Manage this report through the incident';
  end if;
  return new;
end $$;
drop trigger if exists reports_sync_links on public.reports;
create trigger reports_sync_links after update of status,assigned_team_id,assigned_staff_id,is_demo,is_duplicate on public.reports
  for each row execute function public.sync_linked_reports();
drop trigger if exists arrivals_sync_links on public.report_arrivals;
create trigger arrivals_sync_links after insert on public.report_arrivals for each row execute function public.sync_linked_reports();
create or replace view public.public_outage_map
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
where r.status <> 'rejected' and r.master_reference is null;

commit;
