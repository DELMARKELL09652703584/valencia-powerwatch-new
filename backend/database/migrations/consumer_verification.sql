-- After incident_consolidation.sql and secure_staff_provisioning.sql
begin;
grant update (notification_preferences, language) on public.users to authenticated;

-- Staff assignment and profile changes are one admin action, including protected fields.
create or replace function public.edit_staff_profile(p_id uuid, p_fields jsonb) returns public.users
language plpgsql security definer set search_path=public as $$
declare result public.users;
begin
  if not public.is_admin() then raise exception 'Active admin required'; end if;
  if p_fields ? 'team_id' then
    perform public.set_staff_assignment(p_id,(p_fields->>'team_id')::uuid,p_fields->>'coverage_barangay_code');
  end if;
  update public.users set
    full_name=case when p_fields ? 'full_name' then p_fields->>'full_name' else full_name end,
    contact_number=case when p_fields ? 'contact_number' then p_fields->>'contact_number' else contact_number end,
    address=case when p_fields ? 'address' then p_fields->>'address' else address end,
    position=case when p_fields ? 'position' then p_fields->>'position' else position end,
    id_number=case when p_fields ? 'id_number' then p_fields->>'id_number' else id_number end
  where id=p_id and role in ('admin','staff') returning * into result;
  if not found then raise exception 'Account unavailable'; end if;
  return result;
end $$;
revoke all on function public.edit_staff_profile(uuid,jsonb) from public,anon;
grant execute on function public.edit_staff_profile(uuid,jsonb) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('resident-selfies','resident-selfies',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

create table if not exists public.resident_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  object_path text not null unique,
  status text not null default 'pending' check(status in ('pending','verified','rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  reason text
);
create unique index if not exists verification_current on public.resident_verifications(user_id)
  where status in ('pending','verified');
alter table public.resident_verifications enable row level security;
revoke all on public.resident_verifications from public,anon,authenticated;
grant select on public.resident_verifications to authenticated;
grant insert(user_id,object_path) on public.resident_verifications to authenticated;
drop policy if exists verification_participants on public.resident_verifications;
create policy verification_participants on public.resident_verifications for select to authenticated
using(user_id=auth.uid() or public.is_admin());
drop policy if exists verification_request on public.resident_verifications;
create policy verification_request on public.resident_verifications for insert to authenticated
with check(user_id=auth.uid() and split_part(object_path,'/',1)=auth.uid()::text
  and exists(select 1 from public.users where id=auth.uid() and is_active and role='resident')
  and exists(select 1 from storage.objects where bucket_id='resident-selfies' and name=object_path));

drop policy if exists selfie_submit on storage.objects;
create policy selfie_submit on storage.objects for insert to authenticated with check(
  bucket_id='resident-selfies' and split_part(name,'/',1)=auth.uid()::text
  and exists(select 1 from public.users where id=auth.uid() and is_active and role='resident'));
drop policy if exists selfie_review on storage.objects;
create policy selfie_review on storage.objects for select to authenticated using(
  bucket_id='resident-selfies' and (split_part(name,'/',1)=auth.uid()::text or public.is_admin()));
drop policy if exists selfie_cleanup on storage.objects;
create policy selfie_cleanup on storage.objects for delete to authenticated using(
  bucket_id='resident-selfies' and split_part(name,'/',1)=auth.uid()::text
  and not exists(select 1 from public.resident_verifications where object_path=name));

create or replace function public.review_resident(p_id uuid,p_approve boolean,p_reason text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() or p_approve is null then raise exception 'Active admin required'; end if;
  if not p_approve and nullif(trim(p_reason),'') is null then raise exception 'Reason required'; end if;
  update public.resident_verifications set status=case when p_approve then 'verified' else 'rejected' end,
    reviewed_by=auth.uid(), reviewed_at=now(), reason=case when not p_approve then left(trim(p_reason),500) end
    where id=p_id and status='pending';
  if not found then raise exception 'Request already processed'; end if;
end $$;
revoke all on function public.review_resident(uuid,boolean,text) from public,anon;
grant execute on function public.review_resident(uuid,boolean,text) to authenticated;
commit;
