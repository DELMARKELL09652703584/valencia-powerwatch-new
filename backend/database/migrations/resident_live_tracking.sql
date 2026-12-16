-- Run after staff_live_tracking.sql. Existing shares stay admin-only by default.
begin;
alter table public.staff_live_locations add column if not exists share_with_resident boolean not null default false;

-- An older staff client can never accidentally opt a location into resident sharing.
create or replace function public.share_staff_navigation(p_reference text, p_latitude double precision, p_longitude double precision, p_accuracy double precision)
returns void language plpgsql security definer set search_path = public as $$
declare v_user public.users%rowtype; v_report public.reports%rowtype;
begin
  select * into v_user from public.users where id = auth.uid() and role = 'staff' and is_active;
  if not found then raise exception 'Only active staff can share their location.'; end if;
  select * into v_report from public.reports where reference = p_reference and status = 'verified';
  if not found or not (v_report.assigned_staff_id = v_user.id or (v_user.team_id is not null and v_report.assigned_team_id = v_user.team_id)) is true then
    raise exception 'This active report is not assigned to you or your team.';
  end if;
  if p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180 or p_accuracy is null or p_accuracy not between 0 and 1000 then
    raise exception 'Invalid GPS reading.';
  end if;
  insert into public.staff_live_locations(staff_id, report_id, latitude, longitude, accuracy_m, updated_at, share_with_resident)
  values (v_user.id, v_report.id, p_latitude, p_longitude, p_accuracy, now(), false)
  on conflict (staff_id) do update set report_id=excluded.report_id, latitude=excluded.latitude, longitude=excluded.longitude,
    accuracy_m=excluded.accuracy_m, updated_at=excluded.updated_at, share_with_resident=false;
end $$;

create or replace function public.share_staff_navigation_for_report(p_reference text, p_latitude double precision, p_longitude double precision, p_accuracy double precision, p_share_resident boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.share_staff_navigation(p_reference, p_latitude, p_longitude, p_accuracy);
  update public.staff_live_locations set share_with_resident = coalesce(p_share_resident, false) where staff_id = auth.uid();
end $$;

create or replace function public.resident_live_staff_locations(p_reference text)
returns table(latitude double precision, longitude double precision, accuracy_m double precision, updated_at timestamptz)
language sql security definer set search_path = public as $$
  select l.latitude, l.longitude, l.accuracy_m, l.updated_at
  from public.staff_live_locations l
  join public.reports r on r.id = l.report_id and r.status = 'verified' and r.user_id = auth.uid()
  join public.users u on u.id = l.staff_id and u.role = 'staff' and u.is_active
    and (r.assigned_staff_id = u.id or (u.team_id is not null and r.assigned_team_id = u.team_id))
  where r.reference = p_reference and l.share_with_resident and l.updated_at > now() - interval '2 minutes';
$$;
revoke all on function public.share_staff_navigation_for_report(text,double precision,double precision,double precision,boolean) from public, anon, authenticated;
revoke all on function public.resident_live_staff_locations(text) from public, anon, authenticated;
grant execute on function public.share_staff_navigation_for_report(text,double precision,double precision,double precision,boolean) to authenticated;
grant execute on function public.resident_live_staff_locations(text) to authenticated;
commit;
