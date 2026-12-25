-- Apply after repair_job_orders.sql to allow assigning multiple individual technicians at once.
begin;
create or replace function public.save_repair_orders(p_reference text, p_orders jsonb, p_version timestamptz)
returns public.reports language plpgsql security definer set search_path=public as $$
declare
  r public.reports;
  item record;
  existing public.job_orders;
  keep_ids uuid[] := '{}';
  first_team uuid;
  first_staff uuid;
  selected_id uuid;
begin
  if not public.is_admin() then raise exception 'Active admin required'; end if;
  select * into r from public.reports where reference=p_reference and status='verified'
    and master_reference is null for update;
  if not found or r.updated_at is distinct from p_version then raise exception 'Refresh the incident first'; end if;
  if jsonb_typeof(p_orders) is distinct from 'array' then raise exception 'Order list required'; end if;
  for item in select * from jsonb_to_recordset(p_orders) as x(team_id uuid, staff_id uuid, starts_at timestamptz, ends_at timestamptz)
  loop
    if num_nonnulls(item.team_id,item.staff_id) <> 1 or
      (item.staff_id is not null and not exists(
        select 1 from public.users where id=item.staff_id and role='staff' and is_active)) or
      (item.team_id is not null and not exists(select 1 from public.teams where id=item.team_id and status<>'offline'
        and is_demo=r.is_demo))
      then raise exception 'Choose an active staff member or available team'; end if;
    perform pg_advisory_xact_lock(hashtext(coalesce(item.staff_id,item.team_id)::text));
    if item.starts_at is not null and exists(select 1 from public.job_orders j
      where j.report_id<>r.id and j.state='assigned' and j.starts_at is not null
        and (j.team_id=item.team_id or j.staff_id=item.staff_id or exists(
          select 1 from public.users u where u.role='staff' and
            ((u.id=item.staff_id and u.team_id=j.team_id) or (u.id=j.staff_id and u.team_id=item.team_id))))
        and j.starts_at < item.ends_at and j.ends_at > item.starts_at)
      then raise exception 'Schedule conflict'; end if;
    if cardinality(keep_ids)=0 then first_team:=item.team_id; first_staff:=item.staff_id; end if;
    select * into existing from public.job_orders where report_id=r.id and
      (state='draft' or (state='assigned' and team_id is not distinct from item.team_id
        and staff_id is not distinct from item.staff_id)) order by state limit 1;
    if found then
      selected_id:=existing.id;
      if selected_id=any(keep_ids) then raise exception 'Duplicate order'; end if;
      update public.job_orders set team_id=item.team_id, staff_id=item.staff_id,state='assigned',
        starts_at=item.starts_at, ends_at=item.ends_at, changed_by=auth.uid(),changed_at=now()
        where id=selected_id;
    else
      insert into public.job_orders(report_id,team_id,staff_id,state,starts_at,ends_at,changed_by)
        values(r.id,item.team_id,item.staff_id,'assigned',item.starts_at,item.ends_at,auth.uid()) returning id into selected_id;
    end if;
    keep_ids:=array_append(keep_ids,selected_id);
    -- Existing primary assignment trigger handles the first crew.
    if not r.is_demo and ((cardinality(keep_ids)>1 and (existing.id is null or existing.state='draft'))
      or (existing.state='assigned' and (existing.starts_at,existing.ends_at) is distinct from (item.starts_at,item.ends_at))) then
      insert into public.notifications(user_id,type,title,body,report_reference)
      select u.id,'assignment',case u.language when 'fil' then 'Na-update ang trabaho' when 'bce' then 'Na-update ang trabaho' else 'Work order updated' end,r.reference || ' · ' || r.barangay,r.reference
      from public.users u where (u.id=item.staff_id or u.team_id=item.team_id) and u.role='staff' and u.is_active
        and coalesce(u.notification_preferences#>>'{staff,newAssignments}','true') <> 'false';
    end if;
  end loop;
  update public.job_orders set state='cancelled',changed_by=auth.uid(),changed_at=now()
    where report_id=r.id and state='assigned' and not(id=any(keep_ids));
  if cardinality(keep_ids)=0 then
    insert into public.job_orders(report_id,changed_by) values (r.id,auth.uid()) on conflict do nothing;
  end if;
  update public.reports set assigned_team_id=first_team,assigned_staff_id=first_staff
    where id=r.id returning * into r;
  delete from public.staff_live_locations where report_id=r.id and not public.has_repair_order(r.id,staff_id);
  return r;
end $$;
revoke all on function public.save_repair_orders(text,jsonb,timestamptz) from public,anon;
grant execute on function public.save_repair_orders(text,jsonb,timestamptz) to authenticated;
commit;
