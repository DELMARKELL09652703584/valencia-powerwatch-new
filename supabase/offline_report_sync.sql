-- Valencia PowerWatch — Offline Report Sync Integrity, Idempotency & Notifications
-- Safe & idempotent: run once in Supabase Dashboard -> SQL Editor (after report.sql & notification.sql).
begin;

-- 1. Preserve original offline submission timestamps and guarantee idempotency (no duplicates)
alter table public.reports add column if not exists client_submission_id uuid;
alter table public.reports add column if not exists submitted_offline boolean not null default false;

create unique index if not exists reports_client_submission_uidx
  on public.reports (client_submission_id)
  where client_submission_id is not null;

-- Keep genuine offline created_at values while rejecting future/out-of-bounds forged timestamps
create or replace function public.guard_report_offline_metadata()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.submitted_offline := coalesce(new.submitted_offline, false);
  if new.created_at is null
     or new.created_at > now() + interval '5 minutes'
     or new.created_at < now() - interval '30 days' then
    new.created_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists reports_guard_offline_metadata on public.reports;
create trigger reports_guard_offline_metadata
  before insert on public.reports
  for each row execute function public.guard_report_offline_metadata();

-- 2. Notify residents once their report (online or offline-synced) reaches the Admin Portal
create or replace function public.notify_report_submitted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, type, title, body, report_reference)
  values (
    new.user_id,
    'report_status',
    case
      when coalesce(new.submitted_offline, false) then 'Offline report synced to Admin Portal'
      else 'Report submitted to Admin Portal'
    end,
    case
      when coalesce(new.submitted_offline, false) then
        new.reference || ' (Brgy. ' || new.barangay || ') was uploaded and received cleanly by the Admin Portal.'
      else
        new.reference || ' (Brgy. ' || new.barangay || ') was received by the Admin Portal.'
    end,
    new.reference
  );
  return new;
end;
$$;

drop trigger if exists reports_notify_submitted on public.reports;
create trigger reports_notify_submitted
  after insert on public.reports
  for each row execute function public.notify_report_submitted();

commit;
