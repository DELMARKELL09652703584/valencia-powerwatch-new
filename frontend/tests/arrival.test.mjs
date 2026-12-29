import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { confirmArrival, validateArrivalPosition } from '../src/lib/arrival.js'
import {
  pickRouteCalloutPoint,
  pointAlongRoute,
  routeProgress,
  selectAlternativeRoute,
} from '../src/lib/routing.js'

const fix = (latitude = 7.9, longitude = 125.1, accuracy = 10, timestamp = Date.now()) => ({ coords: { latitude, longitude, accuracy }, timestamp })
const pin = [7.9, 125.1]

test('arrival requires a fresh, accurate fix near the actual report pin', async () => {
  assert.equal(validateArrivalPosition(fix(), pin).accuracy, 10)
  assert.throws(() => validateArrivalPosition(fix(7.9, 125.1, 70), pin), /accuracy/)
  assert.throws(() => validateArrivalPosition(fix(7.91, 125.1), pin), /closer/)
  assert.throws(() => validateArrivalPosition(fix(7.9, 125.1, 10, Date.now() - 31000), pin), /out of date/)
  assert.throws(() => validateArrivalPosition(fix(91), pin), /accuracy/)
  let args
  const client = { rpc: async (name, params) => { args = { name, params }; return { data: '2026-01-01T00:00:00Z' } } }
  await confirmArrival(client, 'PW-1', fix(), pin)
  assert.equal(args.name, 'confirm_report_arrival')
  assert.equal(args.params.p_reference, 'PW-1')
  await assert.rejects(confirmArrival({ rpc: async () => ({ error: { code: 'PGRST202' } }) }, 'PW-1', fix(), pin), /not set up/)
})

test('route progress does not claim arrival when far from the route endpoint', () => {
  const route = { geometry: [[7.9, 125.1], [7.9001, 125.1]], steps: [], distance: 11, duration: 10 }
  assert.equal(routeProgress(route, [7.91, 125.1]).arrived, false)
})

test('route guidance helpers interpolate simulation position, select alternatives, and place non-overlapping callouts', () => {
  const primary = {
    geometry: [[7.9, 125.09], [7.91, 125.09], [7.92, 125.09]],
    distance: 2220,
    duration: 240,
    steps: [
      { instruction: 'Head north', routeIndex: 0 },
      { instruction: 'Arrive at pin', routeIndex: 2 },
    ],
  }
  const alt = {
    geometry: [[7.9, 125.09], [7.91, 125.105], [7.92, 125.09]],
    distance: 3100,
    duration: 360,
    steps: [{ instruction: 'Alternate branch', routeIndex: 0 }],
  }
  const combined = { ...primary, alternatives: [alt] }

  const mid = pointAlongRoute(combined, 0.5)
  assert.ok(mid && Math.abs(mid.position[0] - 7.91) < 0.002)
  assert.equal(mid.arrived, false)
  assert.ok(mid.remainingGeometry.length >= 2)
  const end = pointAlongRoute(combined, 1)
  assert.equal(end.arrived, true)
  assert.equal(end.remainingDistanceMeters, 0)

  const switched = selectAlternativeRoute(combined, alt)
  assert.equal(switched.distance, 3100)
  assert.equal(switched.alternatives.length, 1)
  assert.equal(switched.alternatives[0].distance, 2220)

  const primaryCallout = pickRouteCalloutPoint(primary.geometry, [primary.geometry[0], primary.geometry[2]])
  const altCallout = pickRouteCalloutPoint(alt.geometry, [primaryCallout, alt.geometry[0], alt.geometry[2]])
  assert.ok(primaryCallout && altCallout && altCallout[1] > primaryCallout[1])
})

test('arrival SQL enforces assignment, GPS bounds, status and read privacy', async () => {
  const db = new PGlite()
  const migration = await readFile(new URL('../../backend/database/migrations/report_arrivals.sql', import.meta.url), 'utf8')
  const ids = {
    resident: '00000000-0000-4000-8000-000000000001', other: '00000000-0000-4000-8000-000000000002',
    staff: '00000000-0000-4000-8000-000000000003', outsider: '00000000-0000-4000-8000-000000000004',
    teammate: '00000000-0000-4000-8000-000000000005', admin: '00000000-0000-4000-8000-000000000006',
    report: '10000000-0000-4000-8000-000000000001', team: '20000000-0000-4000-8000-000000000001',
  }
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
      create table public.users(id uuid primary key, role text not null, is_active boolean not null default true, team_id uuid);
      create table public.reports(id uuid primary key, reference text, user_id uuid, assigned_staff_id uuid, assigned_team_id uuid, status text, latitude double precision, longitude double precision);
      grant select on public.users, public.reports to authenticated;
      create function public.is_admin() returns boolean language sql security definer as $$ select exists(select 1 from public.users where id = auth.uid() and role = 'admin') $$;
    `)
    for (const id of Object.values(ids).slice(0, 6)) await db.query('insert into auth.users values ($1)', [id])
    await db.query(`insert into public.users(id, role, team_id) values ($1,'resident',null),($2,'resident',null),($3,'staff',$7),($4,'staff',null),($5,'staff',$7),($6,'admin',null)`, [ids.resident, ids.other, ids.staff, ids.outsider, ids.teammate, ids.admin, ids.team])
    await db.query(`insert into public.reports values ($1,'PW-1',$2,$3,$4,'verified',7.9,125.1)`, [ids.report, ids.resident, ids.staff, ids.team])
    await db.exec(migration)
    await assert.rejects(db.transaction(async tx => {
      await tx.exec('set local role anon')
      return tx.query('select public.confirm_report_arrival($1,$2,$3,$4)', ['PW-1', 7.9, 125.1, 10])
    }), /permission denied/)
    const runAs = (id, sql, args = []) => db.transaction(async tx => {
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [id])
      return tx.query(sql, args)
    })
    const call = (id, lat = 7.9, lng = 125.1, accuracy = 10) => runAs(id, 'select public.confirm_report_arrival($1,$2,$3,$4)', ['PW-1', lat, lng, accuracy])
    await assert.rejects(call(ids.resident), /Only active staff/)
    await assert.rejects(call(ids.outsider), /not assigned/)
    await assert.rejects(call(ids.staff, 7.91), /closer/)
    await assert.rejects(call(ids.staff, 7.9, 125.1, 80), /accuracy/)
    await db.query('update public.users set is_active = false where id = $1', [ids.staff])
    await assert.rejects(call(ids.staff), /Only active staff/)
    await db.query('update public.users set is_active = true where id = $1', [ids.staff])
    await assert.rejects(runAs(ids.staff, 'insert into public.report_arrivals(report_id,staff_id,gps_accuracy_m,distance_to_pin_m) values ($1,$2,1,0)', [ids.report, ids.staff]), /permission denied/)
    await call(ids.staff)
    await call(ids.teammate)
    assert.equal((await runAs(ids.resident, 'select * from public.report_arrivals')).rows.length, 2)
    assert.equal((await runAs(ids.admin, 'select * from public.report_arrivals')).rows.length, 2)
    assert.equal((await runAs(ids.other, 'select * from public.report_arrivals')).rows.length, 0)
    assert.equal((await runAs(ids.outsider, 'select * from public.report_arrivals')).rows.length, 0)
    await db.exec("update public.reports set status = 'resolved'")
    await assert.rejects(call(ids.staff), /active verified/)
    await db.exec("update public.reports set status = 'verified', latitude = null")
    await assert.rejects(call(ids.staff), /no captured location/)
  } finally {
    await db.close()
  }
})
