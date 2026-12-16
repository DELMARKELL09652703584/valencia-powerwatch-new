-- Apply once, after user.sql, barangay.sql, and teams.sql. Do not rerun those
-- older scripts afterward: they restore insecure grants and signup behavior.
begin;

alter table public.users add column if not exists coverage_barangay_code text
  references public.barangays(code) on update cascade on delete set null;

-- An invitation is a single-use capability, bound to an email address.
create table if not exists public.staff_provisioning (
  token uuid primary key default gen_random_uuid(),
  email text not null,
  team_id uuid references public.teams(id) on delete set null,
  barangay_code text references public.barangays(code) on delete set null,
  expires_at timestamptz not null default (now() + interval '10 minutes')
);
alter table public.staff_provisioning enable row level security;
revoke all on public.staff_provisioning from public, anon, authenticated;

create or replace function public.authorize_staff_signup(
  p_email text, p_team_id uuid default null, p_barangay_code text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare new_token uuid;
begin
  if not exists (select 1 from public.users where id = auth.uid() and role = 'admin' and is_active) then
    raise exception 'Only active administrators can create staff accounts.';
  end if;
  if nullif(trim(p_email), '') is null then raise exception 'Email is required.'; end if;
  if exists (select 1 from auth.users where lower(email) = lower(trim(p_email))) then
    raise exception 'An account with this email already exists.';
  end if;
  insert into public.staff_provisioning(email, team_id, barangay_code)
    values (lower(trim(p_email)), p_team_id, nullif(trim(p_barangay_code), ''))
    returning token into new_token;
  return new_token;
end;
$$;
revoke all on function public.authorize_staff_signup(text, uuid, text) from public, anon;
grant execute on function public.authorize_staff_signup(text, uuid, text) to authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  invitation public.staff_provisioning%rowtype;
  requested_role text := new.raw_user_meta_data->>'role';
  signup_token text := new.raw_user_meta_data->>'staff_signup_token';
begin
  if requested_role = 'staff' then
    delete from public.staff_provisioning
    where token::text = signup_token and email = lower(trim(new.email)) and expires_at > now()
    returning * into invitation;
    if not found then raise exception 'Staff accounts require administrator authorization.'; end if;
  end if;

  insert into public.users (id, id_number, email, full_name, role, contact_number, address, position, team_id, coverage_barangay_code)
  values (
    new.id,
    case when requested_role = 'staff' then coalesce(nullif(new.raw_user_meta_data->>'id_number', ''), 'STF-' || substr(new.id::text, 1, 8)) else null end,
    new.email,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    case when requested_role = 'staff' then 'staff' else 'resident' end,
    new.raw_user_meta_data->>'contact_number',
    case when requested_role = 'staff' then nullif(new.raw_user_meta_data->>'address', '') else coalesce(new.raw_user_meta_data->>'barangay', new.raw_user_meta_data->>'address', '') end,
    nullif(new.raw_user_meta_data->>'position', ''),
    invitation.team_id,
    invitation.barangay_code
  );
  return new;
end;
$$;

-- Team and coverage are assigned through a privileged, admin-only function.
revoke update on public.users from authenticated;
revoke update (team_id, coverage_barangay_code, role, is_active) on public.users from public, anon, authenticated;
-- REVOKE on a table also removes column grants. Restore only the profile
-- fields needed by the resident portal; existing RLS policies restrict rows.
grant update (full_name, contact_number, address) on public.users to authenticated;
create or replace function public.set_staff_assignment(p_user_id uuid, p_team_id uuid, p_barangay_code text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.users where id = auth.uid() and role = 'admin' and is_active) then
    raise exception 'Only active administrators can assign staff.';
  end if;
  update public.users set team_id = p_team_id, coverage_barangay_code = nullif(trim(p_barangay_code), '')
    where id = p_user_id and role = 'staff';
  if not found then raise exception 'Staff account not found.'; end if;
end;
$$;
revoke all on function public.set_staff_assignment(uuid, uuid, text) from public, anon;
grant execute on function public.set_staff_assignment(uuid, uuid, text) to authenticated;

-- Existing team-management screens also call this function.
create or replace function public.assign_staff_team(p_user_id uuid, p_team_id uuid)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.users where id = auth.uid() and role = 'admin' and is_active) then
    raise exception 'Only active administrators can assign staff teams.';
  end if;
  update public.users set team_id = p_team_id where id = p_user_id and role = 'staff';
  if not found then raise exception 'Staff account not found.'; end if;
end;
$$;
revoke all on function public.assign_staff_team(uuid, uuid) from public, anon;
grant execute on function public.assign_staff_team(uuid, uuid) to authenticated;
commit;
