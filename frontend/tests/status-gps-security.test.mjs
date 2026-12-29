import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import {
  deriveReportStage,
  getReportStageMeta,
  isActiveReportStage,
  isDemoRecord,
  isVerifiedWorkflowStage,
} from '../src/lib/reportStages.js'
import { formatErrorMessage, formatLocationError } from '../src/lib/errors.js'
import { evaluateGpsState } from '../src/lib/gpsStatus.js'
import {
  BARANGAY_PUROK_DIRECTORY,
  VALENCIA_CENTER,
  VERIFIED_VALENCIA_PLACES,
  barangayCenters,
  composeConfirmedPinnedLocation,
  findDirectoryPlaceMatch,
  findNearestBarangay,
  findVerifiedPlaceMatch,
  formatReverseGeocodeAddress,
  getBarangayDirectoryOptions,
  isWithinValenciaBounds,
  resolveBarangayCenter,
  resolveLocationFromCoordinates,
  resolveReportCoordinates,
  searchValenciaLocation,
  suggestValenciaPlaces,
  valenciaBarangays,
} from '../src/lib/geo.js'

test('unified 5-stage report progression transitions cleanly across all portals', () => {
  assert.equal(deriveReportStage({ status: 'pending' }), 'submitted')
  assert.equal(deriveReportStage({ status: 'verified' }), 'verified')
  assert.equal(deriveReportStage({ status: 'verified', assigned_team_id: 't1' }), 'dispatched')
  assert.equal(deriveReportStage({ status: 'verified', assigned_staff_id: 's1' }), 'dispatched')
  assert.equal(
    deriveReportStage({ status: 'verified', assigned_team_id: 't1' }, '2026-12-07T01:00:00Z'),
    'arrived',
  )
  assert.equal(deriveReportStage({ status: 'resolved', assigned_team_id: 't1' }, '2026-12-07T01:00:00Z'), 'resolved')
  assert.equal(deriveReportStage({ status: 'rejected' }), 'rejected')

  assert.equal(getReportStageMeta('submitted').progress, 1)
  assert.equal(getReportStageMeta('verified').progress, 2)
  assert.equal(getReportStageMeta('dispatched').progress, 3)
  assert.equal(getReportStageMeta('arrived').progress, 4)
  assert.equal(getReportStageMeta('resolved').progress, 5)
  assert.equal(getReportStageMeta('rejected').progress, 0)

  assert.equal(isActiveReportStage('submitted'), true)
  assert.equal(isActiveReportStage('arrived'), true)
  assert.equal(isActiveReportStage('resolved'), false)
  assert.equal(isActiveReportStage('rejected'), false)
  assert.equal(isVerifiedWorkflowStage('dispatched'), true)
  assert.equal(isVerifiedWorkflowStage('submitted'), false)
})

test('demo record detector catches is_demo and explicit prefixes without false positives on normal text', () => {
  assert.equal(isDemoRecord({ is_demo: true }), true)
  assert.equal(isDemoRecord({ title: '[DEMO] Test outage' }), true)
  assert.equal(isDemoRecord({ notes: 'SAMPLE: training run' }), true)
  assert.equal(isDemoRecord({ notes: 'Transformer sparking near corner', reference: 'PW-2026-0010' }), false)
})

test('GPS evaluator detects active, weak, stale, unavailable, and denied states', () => {
  const now = 1_700_000_100_000
  const active = evaluateGpsState({ hasFix: true, accuracy: 12, updatedAt: now - 10_000, nowMs: now })
  assert.equal(active.state, 'active')
  assert.equal(active.isWeak, false)
  assert.equal(active.accuracyMeters, 12)

  const weak = evaluateGpsState({ hasFix: true, accuracy: 85, updatedAt: now - 5_000, nowMs: now })
  assert.equal(weak.state, 'active')
  assert.equal(weak.isWeak, true)

  const stale = evaluateGpsState({ hasFix: true, accuracy: 15, updatedAt: now - 75_000, nowMs: now })
  assert.equal(stale.state, 'stale')

  const lost = evaluateGpsState({ hasFix: true, accuracy: 15, updatedAt: now - 75_000, errorState: 'unavailable', nowMs: now })
  assert.equal(lost.state, 'unavailable')

  const blocked = evaluateGpsState({ errorState: 'denied', nowMs: now })
  assert.equal(blocked.state, 'denied')

  const noSignal = evaluateGpsState({ errorState: 'unavailable', accuracy: null, nowMs: now })
  assert.equal(noSignal.state, 'unavailable')
  assert.equal(noSignal.accuracyMeters, null, 'missing accuracy must not render ±0 m')
})

test('Valencia City place search and reverse-geocode fallback locate all 31 barangays and verified puroks accurately', async () => {
  assert.equal(valenciaBarangays.length, 31)
  assert.equal(isWithinValenciaBounds(VALENCIA_CENTER[0], VALENCIA_CENTER[1]), true)

  // Every official PSGC barangay center falls inside Valencia bounds and resolves back to itself.
  for (const center of barangayCenters) {
    assert.equal(
      isWithinValenciaBounds(center.lat, center.lng),
      true,
      `${center.name} center must be inside Valencia bounds`,
    )
    assert.equal(findNearestBarangay(center.lat, center.lng), center.name)
    const resolved = resolveBarangayCenter(center.name)
    assert.ok(resolved && Math.abs(resolved.lat - center.lat) < 0.0001)
  }

  assert.equal(findNearestBarangay(7.9042, 125.0961), 'Poblacion')
  assert.equal(findNearestBarangay(7.971475, 125.138172), 'Mailag')

  const banlag = resolveBarangayCenter('Banlag')
  assert.ok(banlag && banlag.lat > 7.8 && banlag.lng > 125.1)

  const purokSuggestions = suggestValenciaPlaces('Purok 4', 'Mailag')
  assert.equal(purokSuggestions[0].label, 'Purok 4, Brgy. Mailag, Valencia City')

  const formattedRural = formatReverseGeocodeAddress(
    { display_name: 'Valencia, Bukidnon, Northern Mindanao, Philippines' },
    'Lumbayao',
    7.94638,
    125.245028,
  )
  assert.match(formattedRural, /Brgy\. Lumbayao/)

  const offlinePurok = await searchValenciaLocation('Purok 5, Bagontaas', {
    fallbackBarangay: 'Guinoyuran',
    fetchImpl: null,
  })
  assert.equal(offlinePurok.barangay, 'Bagontaas')
  assert.equal(offlinePurok.source, 'directory')
  assert.match(offlinePurok.label, /Purok 5/)

  const unrecordedPurok = await searchValenciaLocation('Purok 99, Bagontaas', {
    fallbackBarangay: 'Guinoyuran',
    fetchImpl: null,
  })
  assert.equal(unrecordedPurok.barangay, 'Bagontaas')
  assert.equal(unrecordedPurok.source, 'catalog')
  assert.match(unrecordedPurok.label, /Purok 99/)

  const onlineHit = await searchValenciaLocation('Purok 3, Poblacion', {
    fallbackBarangay: 'Guinoyuran',
    fetchImpl: async () => ({
      ok: true,
      json: async () => [
        {
          lat: '7.9095',
          lon: '125.0935',
          display_name: 'Laviña Village, Poblacion, Valencia, Bukidnon, Philippines',
          address: { suburb: 'Poblacion', neighbourhood: 'Laviña Village' },
        },
      ],
    }),
  })
  assert.equal(onlineHit.exact, true)
  assert.equal(onlineHit.barangay, 'Poblacion')
  assert.match(onlineHit.label, /Purok 3/)

  // Bare barangay / Quick Locate queries stay centered cleanly on the verified barangay center
  // rather than snapping to a health center or random building inside Nominatim.
  const bareGuinoyuran = await searchValenciaLocation('Brgy. Guinoyuran, Valencia City', {
    fallbackBarangay: 'Poblacion',
    fetchImpl: async () => {
      throw new Error('Nominatim should not hijack bare barangay center selection')
    },
  })
  assert.equal(bareGuinoyuran.barangay, 'Guinoyuran')
  assert.equal(bareGuinoyuran.label, 'Brgy. Guinoyuran, Valencia City')
  assert.equal(bareGuinoyuran.source, 'verified-osm')

  // Purok Magsal vs Tambulan regression in Brgy. Guinoyuran:
  // 1) Searching "Purok Magsal, Guinoyuran" works even when Nominatim lacks the "Purok" prefix.
  const magsalSearch = await searchValenciaLocation('Purok Magsal, Guinoyuran', {
    fallbackBarangay: 'Poblacion',
    fetchImpl: async () => ({ ok: true, json: async () => [] }),
  })
  assert.equal(magsalSearch.exact, true)
  assert.equal(magsalSearch.barangay, 'Guinoyuran')
  assert.equal(magsalSearch.purok, 'Purok Magsal')
  assert.equal(magsalSearch.purokVerified, true)
  assert.ok(Math.abs(magsalSearch.lat - 7.927729) < 0.001)
  assert.ok(Math.abs(magsalSearch.lng - 124.956554) < 0.001)

  // 2) Reverse-geocoding near Magsal Elementary School overrides erroneous Nominatim "Lourdes" village tag.
  const magsalSchoolReverse = resolveLocationFromCoordinates({
    lat: 7.9286002,
    lng: 124.9564077,
    accuracy: 18,
    data: {
      display_name: 'Magsal Elementary School, Lourdes, Valencia, Bukidnon, Philippines',
      address: { amenity: 'Magsal Elementary School', village: 'Lourdes' },
    },
  })
  assert.equal(magsalSchoolReverse.barangay, 'Guinoyuran')
  assert.equal(magsalSchoolReverse.purok, 'Purok Magsal')
  assert.equal(magsalSchoolReverse.purokVerified, true)
  assert.equal(magsalSchoolReverse.pinnedAddress, 'Purok Magsal, Brgy. Guinoyuran, Valencia City')

  // 3) Mid-road reverse-geocode claiming distant "Tambulan, Guinoyuran, Kibalaan" MUST reject Tambulan.
  const falseTambulanReverse = resolveLocationFromCoordinates({
    lat: 7.9180933,
    lng: 124.9693787,
    accuracy: 25,
    data: {
      display_name: 'Tambulan, Guinoyuran, Kibalaan, Valencia, Bukidnon, Philippines',
      address: { road: 'Unnamed Road', hamlet: 'Tambulan', village: 'Guinoyuran' },
    },
  })
  assert.equal(falseTambulanReverse.barangay, 'Guinoyuran')
  assert.equal(falseTambulanReverse.purok, '')
  assert.equal(falseTambulanReverse.purokVerified, false)
  assert.equal(falseTambulanReverse.unverifiedReason, 'unverified_area')
  assert.doesNotMatch(falseTambulanReverse.pinnedAddress, /Tambulan|Kibalaan/i)
  assert.equal(falseTambulanReverse.pinnedAddress, 'Brgy. Guinoyuran, Valencia City')

  // 4) Coarse indoor GPS (>150m) flags coarse GPS and leaves Purok blank instead of guessing.
  const coarseGpsReverse = resolveLocationFromCoordinates({
    lat: 7.927729,
    lng: 124.956554,
    accuracy: 280,
    data: { address: { village: 'Guinoyuran', hamlet: 'Magsal' } },
  })
  assert.equal(coarseGpsReverse.isCoarseGps, true)
  assert.equal(coarseGpsReverse.purok, '')
  assert.equal(coarseGpsReverse.purokVerified, false)

  // 5) Generic numbered puroks never hijack another barangay, and verified places stay self-consistent.
  assert.equal(findVerifiedPlaceMatch('Purok 2', 'Guinoyuran'), null)
  assert.equal(
    composeConfirmedPinnedLocation('Purok Magsal', 'Brgy. Guinoyuran, Valencia City', 'Guinoyuran'),
    'Purok Magsal, Brgy. Guinoyuran, Valencia City',
  )
  assert.deepEqual(resolveReportCoordinates({ barangay: 'Guinoyuran', pinnedLocation: 'Purok Magsal', coordinates: null }), {
    position: [7.927729, 124.956554],
    approximate: true,
  })
  // 6) Other Valencia barangays without mapped OSM puroks preserve typed Purok/Sitio and center accurately.
  const sanCarlosNoComma = await searchValenciaLocation('Purok 3 San Carlos', {
    fallbackBarangay: 'Guinoyuran',
    fetchImpl: null,
  })
  assert.equal(sanCarlosNoComma.barangay, 'San Carlos')
  assert.equal(sanCarlosNoComma.purok, 'Purok 3')
  assert.equal(sanCarlosNoComma.label, 'Purok 3, Brgy. San Carlos, Valencia City')

  const coloniaSitio = await searchValenciaLocation('Sitio Sto. Tomas, Colonia', {
    fallbackBarangay: 'Guinoyuran',
    fetchImpl: null,
  })
  assert.equal(coloniaSitio.barangay, 'Colonia')
  assert.equal(coloniaSitio.purok, 'Sitio Sto. Tomas')
  assert.equal(coloniaSitio.label, 'Sitio Sto. Tomas, Brgy. Colonia, Valencia City')

  const nabagoGps = resolveLocationFromCoordinates({
    lat: 7.963262,
    lng: 125.157710,
    accuracy: 15,
    data: { display_name: 'Nabag-o, Valencia, Bukidnon, Philippines', address: { village: 'Nabag-o' } },
  })
  assert.equal(nabagoGps.barangay, 'Nabag-o')
  assert.equal(nabagoGps.purok, '')
  assert.equal(nabagoGps.unverifiedReason, 'unverified_area')

  // 7) Complete 31-barangay Purok & Sitio directory coverage + alternate spelling resolution
  assert.equal(Object.keys(BARANGAY_PUROK_DIRECTORY).length, 31)
  for (const brgyName of valenciaBarangays) {
    const dir = getBarangayDirectoryOptions(brgyName)
    assert.ok(dir.totalCount > 0, `${brgyName} must have recorded purok/sitio entries`)
  }
  assert.deepEqual(findDirectoryPlaceMatch('Kalimonda, Sugod'), {
    barangay: 'Sugod',
    label: 'Sitio Kalimonda',
    kind: 'sitio',
  })
  assert.deepEqual(findDirectoryPlaceMatch('Sitio Dumagook', 'Sinabuagan'), {
    barangay: 'Sinabuagan',
    label: 'Sitio Dumagook',
    kind: 'sitio',
  })
  const kalimondaSearch = await searchValenciaLocation('Kalimonda, Sugod', {
    fallbackBarangay: 'Guinoyuran',
    fetchImpl: null,
  })
  assert.equal(kalimondaSearch.barangay, 'Sugod')
  assert.equal(kalimondaSearch.purok, 'Sitio Kalimonda')
  assert.equal(kalimondaSearch.source, 'directory')

  const migtugwanSearch = await searchValenciaLocation('Migtugwan, Tugaya', { fetchImpl: null })
  assert.equal(migtugwanSearch.barangay, 'Tugaya')
  assert.equal(migtugwanSearch.source, 'verified-osm')

  const p1MagsalSearch = await searchValenciaLocation('P1 Magsal Guinuyoran', {
    fallbackBarangay: 'Poblacion',
    fetchImpl: null,
  })
  assert.equal(p1MagsalSearch.barangay, 'Guinoyuran')
  assert.equal(p1MagsalSearch.purok, 'Purok 1 Magsal')
  assert.equal(p1MagsalSearch.purokVerified, true)
  assert.ok(Math.abs(p1MagsalSearch.lat - 7.927729) < 0.001)
  assert.ok(Math.abs(p1MagsalSearch.lng - 124.956554) < 0.001)

  const dabongSearch = await searchValenciaLocation('Sitio Dabong-Dabong, Mailag', { fetchImpl: null })
  assert.equal(dabongSearch.barangay, 'Mailag')
  assert.equal(dabongSearch.source, 'verified-osm')

  // Comma-less directory search, shorthand P1-P21, no duplicate Purok stacking, and newly verified barangay sitii
  assert.deepEqual(findDirectoryPlaceMatch('Kalimonda Sugod'), {
    barangay: 'Sugod',
    label: 'Sitio Kalimonda',
    kind: 'sitio',
  })
  assert.deepEqual(findDirectoryPlaceMatch('P7, Mailag'), {
    barangay: 'Mailag',
    label: 'Purok 7',
    kind: 'purok',
  })
  assert.equal(
    composeConfirmedPinnedLocation('Purok 6', 'Purok 2, Brgy. Bagontaas, Valencia City', 'Bagontaas'),
    'Purok 6, Brgy. Bagontaas, Valencia City',
  )
  assert.equal(
    composeConfirmedPinnedLocation('Sitio Kalimonda', 'Purok Magsal, Brgy. Guinoyuran, Valencia City', 'Sugod'),
    'Sitio Kalimonda, Brgy. Sugod, Valencia City',
  )

  for (const [query, expectedBrgy, minLat, minLng] of [
    ['Sitio Dalit, Lumbayao', 'Lumbayao', 7.95, 125.25],
    ['Purok Logdeck, Dagat-Kidavao', 'Dagat-Kidavao', 7.80, 125.14],
    ['Sitio Araneta, Kahaponan', 'Kahaponan', 7.91, 125.15],
    ['Sitio Bagaobawan, Guinoyuran', 'Guinoyuran', 7.92, 124.97],
    ['Cabanuangan, Poblacion', 'Poblacion', 7.91, 125.07],
  ]) {
    const hit = await searchValenciaLocation(query, { fetchImpl: null })
    assert.equal(hit.barangay, expectedBrgy, `${query} must map to ${expectedBrgy}`)
    assert.equal(hit.source, 'verified-osm')
    assert.ok(hit.lat > minLat && hit.lng > minLng)
  }

  // Generic Purok 3 query for Mailag must NOT snap 12km away to another barangay's Purok 3 from Nominatim
  const mailagP3 = await searchValenciaLocation('Purok 3, Mailag', {
    fallbackBarangay: 'Poblacion',
    fetchImpl: async () => ({
      ok: true,
      json: async () => [{ lat: '7.87075', lon: '125.14378', display_name: 'Purok 3, Sinayawan, Valencia' }],
    }),
  })
  assert.equal(mailagP3.barangay, 'Mailag')
  assert.equal(mailagP3.purok, 'Purok 3')
  assert.equal(mailagP3.source, 'directory')

  for (const place of VERIFIED_VALENCIA_PLACES) {
    assert.equal(isWithinValenciaBounds(place.lat, place.lng), true, `${place.label} inside bounds`)
    const check = resolveLocationFromCoordinates({ lat: place.lat, lng: place.lng, accuracy: 10 })
    assert.equal(check.purokVerified, true, `${place.label} should resolve within verified radius`)
    assert.equal(check.barangay, place.barangay, `${place.label} resolves to ${place.barangay}`)
  }
})

test('error formatter hides raw Supabase and Postgres internals while keeping readable reasons', () => {
  assert.doesNotMatch(
    formatErrorMessage({ code: '42501', message: 'new row violates row-level security policy for table "reports"' }),
    /row-level security|42501/i,
  )
  assert.doesNotMatch(
    formatErrorMessage({ code: 'PGRST204', message: "Could not find the 'is_demo' column of 'reports' in the schema cache" }),
    /PGRST204|schema cache/i,
  )
  assert.match(formatErrorMessage({ message: 'Failed to fetch' }), /connection/i)
  assert.match(formatErrorMessage({ message: 'Email not confirmed' }).toLowerCase(), /email not confirmed/)
  assert.match(formatLocationError({ code: 1 }, { forNavigation: true }), /blocked/i)
  assert.match(formatLocationError({ code: 2 }), /pin on the map/i)
})

test('SQL security hardening hides PII from public_outage_map, protects teams/barangays, tags demos, and clears live location on resolve', async () => {
  const db = new PGlite()
  const hardeningSql = await readFile(new URL('../../backend/database/migrations/harden_public_security_and_demo_tags.sql', import.meta.url), 'utf8')
  const ids = {
    resident: '00000000-0000-4000-8000-000000000001',
    staff: '00000000-0000-4000-8000-000000000003',
    admin: '00000000-0000-4000-8000-000000000006',
    team: '20000000-0000-4000-8000-000000000001',
    reportActive: '10000000-0000-4000-8000-000000000001',
    reportRejected: '10000000-0000-4000-8000-000000000002',
    reportArrived: '10000000-0000-4000-8000-000000000003',
  }

  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;

      create table public.users(id uuid primary key, email text, full_name text, role text not null, is_active boolean not null default true, team_id uuid);
      create table public.teams(id uuid primary key, name text, contact_number text, vehicle_plate text, status text);
      create table public.barangays(code text primary key, name text, captain text, contact_number text);
      create table public.reports(
        id uuid primary key, reference text unique, user_id uuid, assigned_staff_id uuid, assigned_team_id uuid,
        outage_type text, started_time text, notes text, barangay text, landmark text, pinned_location text,
        pin_x double precision, pin_y double precision, pin_source text, latitude double precision, longitude double precision,
        accuracy double precision, photos jsonb default '[]'::jsonb, status text, priority text default 'medium',
        is_duplicate boolean default false, staff_remarks text, restoration_eta text, resolved_at timestamptz,
        resolved_by_staff_id uuid, created_at timestamptz default now(), updated_at timestamptz default now()
      );
      create table public.report_arrivals(report_id uuid not null, staff_id uuid not null, arrived_at timestamptz default now(), gps_accuracy_m double precision, distance_to_pin_m double precision, primary key(report_id, staff_id));
      create table public.announcements(id uuid primary key default gen_random_uuid(), title text, body text, category text, published_at timestamptz default now(), created_at timestamptz default now());
      create table public.schedules(id uuid primary key default gen_random_uuid(), title text, barangay text, date date, start_time text, end_time text, type text, description text, status text, created_at timestamptz default now());
      create table public.notifications(id uuid primary key default gen_random_uuid(), user_id uuid, type text, title text, body text, read_at timestamptz);
      create table public.feedback(id uuid primary key default gen_random_uuid(), user_id uuid, rating int);
      create table public.audit_logs(id uuid primary key default gen_random_uuid(), actor_id uuid);
      create table public.system_settings(key text primary key, value text);
      create table public.staff_live_locations(staff_id uuid primary key, report_id uuid not null, latitude double precision, longitude double precision, accuracy_m double precision, updated_at timestamptz default now());

      create function public.is_admin() returns boolean language sql security definer as $$ select exists(select 1 from public.users where id = auth.uid() and role = 'admin') $$;

      alter table public.users enable row level security;
      alter table public.teams enable row level security;
      alter table public.barangays enable row level security;
      alter table public.reports enable row level security;
      alter table public.notifications enable row level security;
      alter table public.system_settings enable row level security;

      create policy "Residents own reports" on public.reports for insert to authenticated with check (auth.uid() = user_id);
      create policy "Residents read own reports" on public.reports for select to authenticated using (auth.uid() = user_id);
      create policy "Staff update assigned" on public.reports for update to authenticated using (assigned_staff_id = auth.uid());

      grant select on public.teams, public.barangays, public.system_settings to authenticated, anon;
      grant select, insert, update on public.reports, public.notifications to authenticated, anon;
      grant select on public.users, public.feedback, public.audit_logs, public.report_arrivals, public.staff_live_locations to anon;
    `)

    for (const id of [ids.resident, ids.staff, ids.admin]) {
      await db.query('insert into auth.users values ($1)', [id])
    }
    await db.query(
      `insert into public.users(id, email, full_name, role, is_active, team_id) values
        ($1, 'res@test.local', 'Juan Resident', 'resident', true, null),
        ($2, 'stf@test.local', 'Ramon Staff', 'staff', true, $4),
        ($3, 'adm@test.local', 'Admin User', 'admin', true, null)`,
      [ids.resident, ids.staff, ids.admin, ids.team],
    )
    await db.query(
      `insert into public.teams(id, name, contact_number, vehicle_plate, status) values ($1, 'Alpha Crew', '+63 917 555 0000', 'VLC-101', 'dispatched')`,
      [ids.team],
    )
    await db.query(
      `insert into public.barangays(code, name, captain, contact_number) values ('VAL-001', 'Poblacion', 'Capt. Dela Cruz', '+63 917 999 8888')`,
    )
    await db.query(
      `insert into public.system_settings(key, value) values ('app_name', 'Valencia PowerWatch'), ('notification_retention_days', '90')`,
    )
    await db.query(
      `insert into public.reports(id, reference, user_id, assigned_staff_id, assigned_team_id, outage_type, started_time, notes, barangay, landmark, pinned_location, pin_x, pin_y, pin_source, latitude, longitude, status, priority)
       values
         ($1, 'PW-2026-0001', $2, $3, $4, 'line-fault', '8:00 AM', 'PRIVATE HOUSEHOLD NOTE: Gate is green', 'Poblacion', 'House #42 beside Maria Sari-Sari', 'exact street 123', 50, 50, 'gps', 7.9067891, 125.0941234, 'verified', 'high'),
         ($5, 'PW-2026-0002', $2, null, null, 'other', '9:00 AM', 'SECRET REJECTED', 'Lumbo', 'Private', 'Private', 50, 50, 'manual', 7.91, 125.10, 'rejected', 'low'),
         ($6, 'TEST-2026-0003', $2, $3, $4, 'transformer-issue', '10:00 AM', '[DEMO] Practice outage', 'Mailag', 'Demo landmark', 'Demo pin', 50, 50, 'gps', 7.89, 125.11, 'verified', 'medium')`,
      [ids.reportActive, ids.resident, ids.staff, ids.team, ids.reportRejected, ids.reportArrived],
    )
    await db.query(
      `insert into public.report_arrivals(report_id, staff_id, gps_accuracy_m, distance_to_pin_m) values ($1, $2, 12, 20)`,
      [ids.reportArrived, ids.staff],
    )
    await db.query(
      `insert into public.staff_live_locations(staff_id, report_id, latitude, longitude, accuracy_m) values ($1, $2, 7.906, 125.094, 10)`,
      [ids.staff, ids.reportActive],
    )

    await db.exec(hardeningSql)

    // 1. Verify anon cannot read base PII tables
    for (const table of ['reports', 'users', 'teams', 'barangays', 'feedback', 'audit_logs', 'report_arrivals', 'staff_live_locations', 'notifications']) {
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.exec('set local role anon')
          return tx.query(`select * from public.${table}`)
        }),
        /permission denied/,
      )
    }

    // 2. Verify public_outage_map exposes ONLY sanitized outage fields & rounds coordinates (~110m)
    const anonMap = await db.transaction(async (tx) => {
      await tx.exec('set local role anon')
      return tx.query('select * from public.public_outage_map order by reference')
    })
    assert.equal(anonMap.rows.length, 2, 'rejected report must stay hidden from public map')
    const cols = Object.keys(anonMap.rows[0])
    for (const sensitiveCol of ['id', 'user_id', 'notes', 'landmark', 'pinned_location', 'photos', 'staff_remarks', 'assigned_staff_id', 'assigned_team_id', 'accuracy']) {
      assert.equal(cols.includes(sensitiveCol), false, `public_outage_map must not expose ${sensitiveCol}`)
    }
    assert.deepEqual(cols.sort(), ['barangay', 'created_at', 'is_demo', 'latitude', 'longitude', 'outage_type', 'priority', 'reference', 'resolved_at', 'stage', 'status', 'updated_at'].sort())

    const liveRow = anonMap.rows.find((r) => r.reference === 'PW-2026-0001')
    assert.equal(liveRow.stage, 'dispatched')
    assert.equal(liveRow.is_demo, false)
    assert.equal(liveRow.latitude, 7.907) // rounded to 3 decimals (~110m privacy zone)
    assert.equal(liveRow.longitude, 125.094)

    const demoRow = anonMap.rows.find((r) => r.reference === 'TEST-2026-0003')
    assert.equal(demoRow.stage, 'arrived')
    assert.equal(demoRow.is_demo, true)

    // 3. Verify resident cannot read teams, barangays, or internal settings
    const runAs = (id, sql, params = []) =>
      db.transaction(async (tx) => {
        await tx.exec('set local role authenticated')
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id])
        return tx.query(sql, params)
      })
    assert.equal((await runAs(ids.resident, 'select * from public.teams')).rows.length, 0)
    assert.equal((await runAs(ids.resident, 'select * from public.barangays')).rows.length, 0)
    assert.equal((await runAs(ids.staff, 'select * from public.teams')).rows.length, 1)
    assert.equal((await runAs(ids.staff, 'select * from public.barangays')).rows.length, 1)

    const residentSettings = await runAs(ids.resident, 'select key from public.system_settings')
    assert.deepEqual(residentSettings.rows.map((r) => r.key), ['app_name'])

    // 4. Verify resident cannot spoof is_demo on insert, and only admin can toggle set_report_demo_flag
    await runAs(
      ids.resident,
      `insert into public.reports(id, reference, user_id, outage_type, started_time, barangay, pin_x, pin_y, pin_source, status, is_demo)
       values ('10000000-0000-4000-8000-000000000099', 'PW-2026-0099', $1, 'other', 'Now', 'Lumbo', 50, 50, 'manual', 'pending', true)`,
      [ids.resident],
    )
    const inserted = await db.query("select is_demo from public.reports where reference = 'PW-2026-0099'")
    assert.equal(inserted.rows[0].is_demo, false, 'non-admin insert must force is_demo=false')

    await assert.rejects(
      runAs(ids.resident, "select public.set_report_demo_flag('PW-2026-0099', true)"),
      /Only active administrators/,
    )
    await runAs(ids.admin, "select public.set_report_demo_flag('PW-2026-0099', true)")
    const updatedDemo = await db.query("select is_demo from public.reports where reference = 'PW-2026-0099'")
    assert.equal(updatedDemo.rows[0].is_demo, true)

    // 5. Verify closing/resolving report automatically stops active live location sharing in DB
    assert.equal((await db.query('select * from public.staff_live_locations')).rows.length, 1)
    await db.query("update public.reports set status = 'resolved' where id = $1", [ids.reportActive])
    assert.equal((await db.query('select * from public.staff_live_locations')).rows.length, 0)
  } finally {
    await db.close()
  }
})
