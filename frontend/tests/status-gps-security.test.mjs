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
import { isValenciaCityGeocode, matchBarangayFromGeocode } from '../src/lib/geo.js'
import { isValidCoordinates, normalizeGpsPosition } from '../src/lib/location.js'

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
})

test('location helpers reject invalid GPS coordinates and preserve unknown accuracy', () => {
  assert.equal(isValidCoordinates(7.9, 125.1), true)
  assert.equal(isValidCoordinates(91, 125.1), false)
  assert.equal(isValidCoordinates(7.9, Number.NaN), false)
  assert.deepEqual(
    normalizeGpsPosition({
      coords: { latitude: 7.9, longitude: 125.1, accuracy: Number.NaN },
      timestamp: 123,
    }),
    { latitude: 7.9, longitude: 125.1, accuracy: null, timestamp: 123 },
  )
  assert.equal(normalizeGpsPosition({ coords: { latitude: 91, longitude: 125.1 } }), null)
})

test('barangay reverse lookup needs an exact structured match inside Valencia City', () => {
  const localAddress = { country_code: 'ph', city: 'Valencia City', suburb: 'Poblacion' }
  assert.equal(isValenciaCityGeocode({ address: localAddress }), true)
  assert.equal(
    matchBarangayFromGeocode({
      address: localAddress,
      display_name: 'Poblacion, Valencia City, Bukidnon, Philippines',
    }),
    'Poblacion',
  )
  assert.equal(
    matchBarangayFromGeocode({
      address: { country_code: 'ph', city: 'Valencia City' },
      display_name: 'Poblacion Road, Valencia City, Bukidnon, Philippines',
    }),
    null,
  )
  assert.equal(
    matchBarangayFromGeocode({
      address: { country_code: 'ph', city: 'Malaybalay', suburb: 'Poblacion' },
    }),
    null,
  )
  assert.equal(isValenciaCityGeocode({ address: { country_code: 'ph', town: 'Valencia' } }), false)
  assert.equal(
    isValenciaCityGeocode({
      address: { country_code: 'ph', town: 'Valencia', province: 'Bukidnon' },
    }),
    true,
  )
})

test('purok migration preserves existing report rows and adds an empty optional label', async () => {
  const db = new PGlite()
  try {
    await db.exec('create table public.reports (id integer primary key, barangay text not null)')
    await db.exec("insert into public.reports values (1, 'Poblacion')")
    const migration = await readFile(
      new URL('../../backend/database/migrations/report_purok.sql', import.meta.url),
      'utf8',
    )
    await db.exec(migration)
    const result = await db.query('select id, barangay, purok from public.reports')
    assert.deepEqual(result.rows, [{ id: 1, barangay: 'Poblacion', purok: null }])
    await db.exec(migration)
  } finally {
    await db.close()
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
