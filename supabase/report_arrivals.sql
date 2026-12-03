-- Apply after user.sql, report.sql and teams.sql. This migration does not alter
-- existing reports. Arrival is a staff confirmation, not proof against GPS spoofing.
begin;

create table if not exists public.report_arrivals (
  report_id uuid not null references public.reports(id) on delete cascade,
  staff_id uuid not null references auth.users(id) on delete cascade,
  arrived_at timestamptz not null default now(),
  gps_accuracy_m double precision not null,
  distance_to_pin_m double precision not null,
  primary key (report_id, staff_id)
);

alter table public.report_arrivals enable row level security;
revoke all on public.report_arrivals from public, anon, authenticated;
grant select on public.report_arrivals to authenticated;

drop policy if exists "Report participants can read arrivals" on public.report_arrivals;
create policy "Report participants can read arrivals" on public.report_arrivals
for select to authenticated
using (
  exists (
    select 1 from public.reports r
    where r.id = report_arrivals.report_id
      and (
        r.user_id = (select auth.uid())
        or (select public.is_admin())
        or exists (
          select 1 from public.users u
          where u.id = (select auth.uid()) and u.role = 'staff' and u.is_active
            and (r.assigned_staff_id = u.id or (u.team_id is not null and r.assigned_team_id = u.team_id))
        )
      )
  )
);

create or replace function public.confirm_report_arrival(
  p_reference text, p_latitude double precision, p_longitude double precision, p_accuracy double precision
)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  v_user public.users%rowtype;
  v_report public.reports%rowtype;
  v_distance double precision;
  v_arrived_at timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in to confirm arrival.'; end if;
  select * into v_user from public.users where id = auth.uid() and role = 'staff' and is_active;
  if not found then raise exception 'Only active staff can confirm arrival.'; end if;

  select * into v_report from public.reports where reference = p_reference for update;
  if not found then raise exception 'Report not found.'; end if;
  if not (v_report.assigned_staff_id = v_user.id or
      (v_user.team_id is not null and v_report.assigned_team_id = v_user.team_id)) is true then
    raise exception 'This report is not assigned to you or your team.';
  end if;
  if v_report.status <> 'verified' then raise exception 'Arrival is available only for active verified reports.'; end if;
  if v_report.latitude is null or v_report.longitude is null then
    raise exception 'This report has no captured location pin.';
  end if;
  if p_latitude is null or p_longitude is null or p_accuracy is null
    or p_latitude not between -90 and 90 or p_longitude not between -180 and 180
    or p_accuracy not between 0 and 50 then
    raise exception 'A current GPS fix with accuracy of 50 metres or better is required.';
  end if;
  if v_report.latitude not between -90 and 90 or v_report.longitude not between -180 and 180 then
    raise exception 'The report location is invalid.';
  end if;
  v_distance := 2 * 6371000 * asin(sqrt(least(1.0,
    power(sin(radians((v_report.latitude - p_latitude) / 2)), 2)
    + cos(radians(p_latitude)) * cos(radians(v_report.latitude))
      * power(sin(radians((v_report.longitude - p_longitude) / 2)), 2)
  )));
  if v_distance + p_accuracy > 150 then
    raise exception 'Move closer to the reported pin before confirming arrival.';
  end if;
  insert into public.report_arrivals (report_id, staff_id, gps_accuracy_m, distance_to_pin_m)
  values (v_report.id, v_user.id, p_accuracy, v_distance)
  on conflict (report_id, staff_id) do update
    set arrived_at = now(), gps_accuracy_m = excluded.gps_accuracy_m, distance_to_pin_m = excluded.distance_to_pin_m
  returning arrived_at into v_arrived_at;
  return v_arrived_at;
end;
$$;
revoke all on function public.confirm_report_arrival(text, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.confirm_report_arrival(text, double precision, double precision, double precision) to authenticated;
commit;
