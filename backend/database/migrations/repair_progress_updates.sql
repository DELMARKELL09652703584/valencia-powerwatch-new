-- Run after repair_job_orders.sql. Writes serialize on the incident, including offline replay.
begin;
create table if not exists public.repair_updates (
  id uuid primary key,
  report_id uuid not null references public.reports(id) on delete cascade,
  order_id uuid not null references public.job_orders(id) on delete cascade,
  staff_id uuid references public.users(id) on delete set null,
  remarks text,
  eta text,
  evidence jsonb not null default '[]',
  finished boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists repair_updates_report on public.repair_updates(report_id, created_at);
alter table public.repair_updates enable row level security;
revoke all on public.repair_updates from public,anon,authenticated;
grant select on public.repair_updates to authenticated;
drop policy if exists progress_participants on public.repair_updates;
create policy progress_participants on public.repair_updates for select to authenticated
  using(public.is_admin() or public.my_repair_report(report_id));

create or replace function public.record_repair_update(
  p_id uuid, p_order uuid, p_reference text, p_finished boolean, p_remarks text, p_eta text, p_files jsonb
) returns public.reports language plpgsql security definer set search_path = public as $$
declare
  r public.reports;
  j public.job_orders;
  member public.users;
  files jsonb;
  done boolean;
begin
  select * into member from public.users where id=auth.uid() and role='staff' and is_active for share;
  if not found then raise exception 'Active staff required'; end if;
  select * into r from public.reports where reference=p_reference and master_reference is null for update;
  if not found or not public.my_repair_report(r.id) then raise exception 'Assignment changed'; end if;
  if exists(select 1 from public.repair_updates where id=p_id and report_id=r.id and staff_id=member.id)
    then return r; end if;
  select * into j from public.job_orders where id=p_order and report_id=r.id and state='assigned'
    and (staff_id=member.id or team_id=member.team_id) for update;
  if not found or r.status<>'verified' then raise exception 'Assignment changed'; end if;
  if not p_finished and nullif(trim(p_remarks),'') is null then raise exception 'Progress remarks required'; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files)>3 or exists(
    select 1 from jsonb_array_elements(p_files) f where split_part(coalesce(f->>'path',''), '/', 1)<>member.id::text
      or not exists(select 1 from storage.objects where bucket_id='report-evidence' and name=f->>'path'))
    then raise exception 'Invalid evidence'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'path',f->>'path','kind',case when f->>'kind'='video' then 'video' else 'image' end,
    'label',left(f->>'label',100),'uploadedBy','staff','uploaded_by_id',member.id,'uploaded_by_name',member.full_name,
    'team_name',(select name from public.teams where id=j.team_id),'uploaded_at',now())), '[]'::jsonb)
    into files from jsonb_array_elements(p_files) f;
  insert into public.repair_updates(id,report_id,order_id,staff_id,remarks,eta,evidence,finished)
    values(p_id,r.id,j.id,member.id,nullif(trim(p_remarks),''),nullif(trim(p_eta),''),files,p_finished);
  if p_finished then
    update public.job_orders set state='completed',changed_at=now(),changed_by=member.id where id=j.id;
    delete from public.staff_live_locations where report_id=r.id and not public.has_repair_order(r.id,staff_id);
  end if;
  done:=p_finished and not exists(select 1 from public.job_orders where report_id=r.id and state='assigned');
  update public.reports set photos=photos || files,
    staff_remarks=coalesce(nullif(trim(p_remarks),''),staff_remarks),
    restoration_eta=coalesce(nullif(trim(p_eta),''),restoration_eta),
    status=case when done then 'resolved' else 'verified' end,
    resolved_by_staff_id=case when done then member.id else null end
  where id=r.id returning * into r;
  return r;
end $$;
revoke all on function public.record_repair_update(uuid,uuid,text,boolean,text,text,jsonb) from public,anon;
grant execute on function public.record_repair_update(uuid,uuid,text,boolean,text,text,jsonb) to authenticated;
commit;
