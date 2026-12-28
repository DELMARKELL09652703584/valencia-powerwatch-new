-- Add an optional resident-entered purok label without changing existing reports.
begin;

alter table public.reports
  add column if not exists purok text;

comment on column public.reports.purok is
  'Resident-entered purok/sitio label; not validated against a boundary dataset.';

commit;
