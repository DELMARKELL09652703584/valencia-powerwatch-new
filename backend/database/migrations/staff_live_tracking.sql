-- Live navigation sharing: current position only, available to active admins.
begin;
create table if not exists public.staff_live_locations (
  staff_id uuid primary key references auth.users(id) on delete cascade,
  report_id uuid not null references public.reports(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_m double precision not null,
  updated_at timestamptz not null default now()
);
alter table public.staff_live_locations enable row level security;
revoke all on public.staff_live_locations from public, anon, authenticated;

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
  insert into public.staff_live_locations(staff_id, report_id, latitude, longitude, accuracy_m, updated_at)
  values (v_user.id, v_report.id, p_latitude, p_longitude, p_accuracy, now())
  on conflict (staff_id) do update set report_id=excluded.report_id, latitude=excluded.latitude, longitude=excluded.longitude, accuracy_m=excluded.accuracy_m, updated_at=excluded.updated_at;
end $$;

create or replace function public.stop_staff_navigation_sharing()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in required.'; end if;
  delete from public.staff_live_locations where staff_id = auth.uid();
end $$;

create or replace function public.admin_live_staff_locations()
returns table(staff_id uuid, staff_name text, team_name text, report_reference text, latitude double precision, longitude double precision, accuracy_m double precision, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin' and u.is_active) then
    raise exception 'Only active administrators can view live locations.';
  end if;
  return query
    select l.staff_id, coalesce(u.full_name, 'Staff'), coalesce(t.name, 'No team'), r.reference,
      l.latitude, l.longitude, l.accuracy_m, l.updated_at
    from public.staff_live_locations l
    join public.users u on u.id = l.staff_id and u.role = 'staff' and u.is_active
    join public.reports r on r.id = l.report_id and r.status = 'verified'
      and (r.assigned_staff_id = u.id or (u.team_id is not null and r.assigned_team_id = u.team_id))
    left join public.teams t on t.id = u.team_id
    where l.updated_at > now() - interval '2 minutes';
end $$;
revoke all on function public.share_staff_navigation(text, double precision, double precision, double precision) from public, anon, authenticated;
revoke all on function public.stop_staff_navigation_sharing() from public, anon, authenticated;
revoke all on function public.admin_live_staff_locations() from public, anon, authenticated;
grant execute on function public.share_staff_navigation(text, double precision, double precision, double precision) to authenticated;
grant execute on function public.stop_staff_navigation_sharing() to authenticated;
grant execute on function public.admin_live_staff_locations() to authenticated;

create or replace function public.clear_live_location_on_report_close()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('resolved', 'rejected') and old.status is distinct from new.status then
    delete from public.staff_live_locations where report_id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists reports_clear_live_location_on_close on public.reports;
create trigger reports_clear_live_location_on_close
  after update of status on public.reports
  for each row execute function public.clear_live_location_on_report_close();

commit;
