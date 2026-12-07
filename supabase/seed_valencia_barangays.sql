-- Run in Supabase SQL Editor to add Valencia City's 31 barangays to the directory.
-- Source: https://psa.gov.ph/classification/psgc/barangays/1001321000
-- Codes are the official 10-digit PSGC codes. Existing entries keep their data.
-- Blank contact details and 0 for total_households mean data has not been entered.
-- Add verified contact details, household counts and map pins in the Admin Portal.

with directory (code, name) as (
  values
    ('1001321001', 'Bagontaas'),
    ('1001321002', 'Banlag'),
    ('1001321003', 'Barobo'),
    ('1001321004', 'Batangan'),
    ('1001321005', 'Catumbalon'),
    ('1001321006', 'Colonia'),
    ('1001321007', 'Concepcion'),
    ('1001321008', 'Dagat-Kidavao'),
    ('1001321010', 'Guinoyuran'),
    ('1001321011', 'Kahaponan'),
    ('1001321012', 'Laligan'),
    ('1001321013', 'Lilingayon'),
    ('1001321014', 'Lourdes'),
    ('1001321015', 'Lumbayao'),
    ('1001321016', 'Lumbo'),
    ('1001321017', 'Lurugan'),
    ('1001321018', 'Maapag'),
    ('1001321019', 'Mabuhay'),
    ('1001321020', 'Mailag'),
    ('1001321021', 'Mt. Nebo'),
    ('1001321022', 'Nabag-o'),
    ('1001321023', 'Pinatilan'),
    ('1001321024', 'Poblacion'),
    ('1001321025', 'San Carlos'),
    ('1001321026', 'San Isidro'),
    ('1001321028', 'Sinabuagan'),
    ('1001321029', 'Sinayawan'),
    ('1001321030', 'Sugod'),
    ('1001321033', 'Tongantongan'),
    ('1001321034', 'Tugaya'),
    ('1001321035', 'Vintar')
),
existing as (
  select d.code
  from directory d
  where exists (
    select 1 from public.barangays b
    where lower(btrim(b.name)) = lower(d.name)
  )
),
added as (
  insert into public.barangays (code, name, captain, contact_number, total_households)
  select d.code, d.name, '', '', 0
  from directory d
  where not exists (select 1 from existing e where e.code = d.code)
  on conflict do nothing
  returning code
)
select
  (select count(*) from added) as newly_added,
  (select count(*) from existing) + (select count(*) from added) as official_barangays_present,
  (select count(*) from directory) as official_barangays_expected;
