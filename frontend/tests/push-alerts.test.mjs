import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import {
  resolveNotificationTargetUrl,
  shouldDeliverNotificationRow,
  urlBase64ToUint8Array,
} from '../src/lib/pushAlerts.js'

test('push alert helpers route URLs, decode VAPID keys, and filter user preferences cleanly', () => {
  const bytes = urlBase64ToUint8Array('SGVsbG8')
  assert.equal(Buffer.from(bytes).toString('utf8'), 'Hello')

  assert.equal(
    resolveNotificationTargetUrl({ type: 'assignment', reportReference: 'PW-2026-0005' }, 'staff'),
    '/staff/map?job=PW-2026-0005',
  )
  assert.equal(
    resolveNotificationTargetUrl({ type: 'report_status', report_reference: 'PW-2026-0009' }, 'resident'),
    '/community/reports/PW-2026-0009',
  )
  assert.equal(
    resolveNotificationTargetUrl({ type: 'announcement' }, 'resident'),
    '/community/announcements',
  )

  assert.equal(shouldDeliverNotificationRow({ id: '1', type: 'report_status', read_at: null }, {}), true)
  assert.equal(
    shouldDeliverNotificationRow({ id: '1', type: 'report_status', read_at: '2026-12-07T00:00:00Z' }, {}),
    false,
  )
  assert.equal(
    shouldDeliverNotificationRow({ id: '1', type: 'announcement', read_at: null }, { outageAlerts: false }),
    false,
  )
  assert.equal(
    shouldDeliverNotificationRow({ id: '1', type: 'assignment', read_at: null }, { staff: { newAssignments: false } }),
    false,
  )
  assert.equal(
    shouldDeliverNotificationRow({ id: '1', type: 'report_status', read_at: null }, { devicePushEnabled: false }),
    false,
  )
})

test('SQL triggers notify staff teams, residents nearby/on dispatch/arrival, and matching barangay residents', async () => {
  const db = new PGlite()
  const migration = await readFile(new URL('../../backend/database/migrations/push_and_alert_triggers.sql', import.meta.url), 'utf8')
  const ids = {
    resident: '00000000-0000-4000-8000-000000000001',
    otherResident: '00000000-0000-4000-8000-000000000002',
    staffA: '00000000-0000-4000-8000-000000000003',
    staffB: '00000000-0000-4000-8000-000000000004',
    admin: '00000000-0000-4000-8000-000000000006',
    team: '20000000-0000-4000-8000-000000000001',
    report: '10000000-0000-4000-8000-000000000001',
  }

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;

      create table public.teams (
        id uuid primary key,
        name text not null
      );
      create table public.users (
        id uuid primary key,
        role text not null,
        is_active boolean not null default true,
        address text,
        team_id uuid,
        notification_preferences jsonb not null default '{}'::jsonb
      );
      create function public.is_admin() returns boolean language sql security definer as $$
        select exists (select 1 from public.users where id = auth.uid() and role = 'admin' and is_active)
      $$;
      create table public.barangays (
        code text primary key,
        name text not null,
        captain text not null,
        contact_number text not null
      );
      create table public.reports (
        id uuid primary key,
        reference text not null unique,
        user_id uuid not null,
        assigned_staff_id uuid,
        assigned_team_id uuid,
        outage_type text not null,
        barangay text not null,
        priority text not null default 'medium',
        status text not null default 'verified',
        latitude double precision,
        longitude double precision
      );
      create table public.report_arrivals (
        report_id uuid not null,
        staff_id uuid not null,
        arrived_at timestamptz not null default now(),
        gps_accuracy_m double precision not null,
        distance_to_pin_m double precision not null,
        primary key (report_id, staff_id)
      );
      create table public.staff_live_locations (
        staff_id uuid primary key,
        report_id uuid not null,
        latitude double precision not null,
        longitude double precision not null,
        accuracy_m double precision not null,
        updated_at timestamptz not null default now()
      );
      create table public.announcements (
        id uuid primary key default gen_random_uuid(),
        title text not null,
        body text not null,
        barangay text,
        category text not null default 'advisory',
        is_demo boolean not null default false,
        published_at timestamptz not null default now()
      );
      create table public.notifications (
        id uuid primary key default gen_random_uuid(),
        user_id uuid not null,
        type text not null,
        title text not null,
        body text,
        report_reference text,
        read_at timestamptz,
        created_at timestamptz not null default now()
      );
      grant select on public.users, public.reports, public.notifications to authenticated;
    `)

    for (const uid of [ids.resident, ids.otherResident, ids.staffA, ids.staffB, ids.admin]) {
      await db.query('insert into auth.users values ($1)', [uid])
    }
    await db.query(`insert into public.teams values ($1, 'Team Alpha')`, [ids.team])
    await db.query(
      `insert into public.users (id, role, address, team_id) values
        ($1, 'resident', 'Guinoyuran', null),
        ($2, 'resident', 'Poblacion', null),
        ($3, 'staff', 'Poblacion', $6),
        ($4, 'staff', 'Poblacion', $6),
        ($5, 'admin', null, null)`,
      [ids.resident, ids.otherResident, ids.staffA, ids.staffB, ids.admin, ids.team],
    )
    await db.query(`insert into public.barangays values ('VAL-001', 'Guinoyuran', 'Capt. Reyes', '+63 917 888 0001')`)
    await db.query(
      `insert into public.reports (id, reference, user_id, outage_type, barangay, priority, status, latitude, longitude)
       values ($1, 'PW-2026-0050', $2, 'transformer-issue', 'Guinoyuran', 'high', 'verified', 7.9, 125.1)`,
      [ids.report, ids.resident],
    )

    await db.exec(migration)

    // 1. Dispatching to team notifies BOTH team members + resident + logs Barangay Captain SMS delivery
    await db.query(`update public.reports set assigned_team_id = $1 where id = $2`, [ids.team, ids.report])

    const staffAlerts = await db.query(
      `select user_id, title from public.notifications where type = 'assignment' and report_reference = 'PW-2026-0050'`,
    )
    assert.equal(staffAlerts.rows.length, 2, 'Both active members on dispatched team must receive assignment alert')

    const residentDispatchAlert = await db.query(
      `select title, body from public.notifications where user_id = $1 and title = 'Response team dispatched'`,
      [ids.resident],
    )
    assert.equal(residentDispatchAlert.rows.length, 1)
    assert.match(residentDispatchAlert.rows[0].body, /Team Alpha/)

    const captainAlert = await db.query(
      `select recipient_label, recipient_contact, channel from public.alert_deliveries where report_reference = 'PW-2026-0050'`,
    )
    assert.equal(captainAlert.rows.length, 1)
    assert.equal(captainAlert.rows[0].channel, 'sms')
    assert.equal(captainAlert.rows[0].recipient_contact, '+63 917 888 0001')

    // 2. Crew far away (> 1 km) triggers zero nearby alert; moving within ~200m triggers ONE nearby alert
    await db.query(
      `insert into public.staff_live_locations (staff_id, report_id, latitude, longitude, accuracy_m)
       values ($1, $2, 7.92, 125.1, 10)`,
      [ids.staffA, ids.report],
    )
    assert.equal(
      (await db.query(`select 1 from public.notifications where user_id = $1 and title = 'Response crew is nearby'`, [ids.resident])).rows.length,
      0,
    )

    await db.query(
      `update public.staff_live_locations set latitude = 7.9015, longitude = 125.1 where staff_id = $1`,
      [ids.staffA],
    )
    await db.query(
      `update public.staff_live_locations set latitude = 7.9008, longitude = 125.1 where staff_id = $1`,
      [ids.staffA],
    )
    assert.equal(
      (await db.query(`select 1 from public.notifications where user_id = $1 and title = 'Response crew is nearby'`, [ids.resident])).rows.length,
      1,
      'Repeated GPS pings inside 500m must emit only one nearby alert',
    )

    // 3. Arrival trigger alerts resident
    await db.query(
      `insert into public.report_arrivals (report_id, staff_id, gps_accuracy_m, distance_to_pin_m)
       values ($1, $2, 8, 12)`,
      [ids.report, ids.staffA],
    )
    assert.equal(
      (await db.query(`select 1 from public.notifications where user_id = $1 and title = 'Response crew arrived on site'`, [ids.resident])).rows.length,
      1,
    )

    // 4. Barangay-targeted advisory notifies ONLY matching resident (Guinoyuran) and ignores Poblacion + demo advisories
    await db.query(
      `insert into public.announcements (title, body, barangay, category) values ('Emergency Feeder Trip', 'Line trip along Purok 2', 'Guinoyuran', 'advisory')`,
    )
    await db.query(
      `insert into public.announcements (title, body, barangay, category, is_demo) values ('Sample Advisory', 'Should skip', 'Guinoyuran', 'advisory', true)`,
    )
    const advisoryAlerts = await db.query(
      `select user_id, title from public.notifications where type = 'announcement'`,
    )
    assert.equal(advisoryAlerts.rows.length, 1)
    assert.equal(advisoryAlerts.rows[0].user_id, ids.resident)

    // 5. RLS privacy check: anon denied & resident denied from reading alert_deliveries or other user subscriptions
    await db.transaction(async (tx) => {
      await tx.exec('set local role authenticated')
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [ids.resident])
      await tx.query(
        `insert into public.push_subscriptions (user_id, endpoint, mode) values ($1, 'pw-local-pwa:r1', 'local_pwa')`,
        [ids.resident],
      )
      const deliveries = await tx.query(`select * from public.alert_deliveries`)
      assert.equal(deliveries.rows.length, 0, 'Residents must never see liaison phone numbers or alert logs')
    })

    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        return tx.query('select * from public.push_subscriptions')
      }),
      /permission denied/,
    )
  } finally {
    await db.close()
  }
})

test('Express push config and alert dispatch enforce admin authorization and relay webhooks cleanly', async () => {
  const webhookHits = []
  const upstream = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://localhost')
      const bodyStr = Buffer.concat(chunks).toString('utf8')
      const json = (value, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(value))
      }
      if (url.pathname === '/auth/v1/user') {
        const token = req.headers.authorization?.replace(/^Bearer /, '')
        if (token === 'admin-token') return json({ id: 'a1', role: 'authenticated' })
        if (token === 'resident-token') return json({ id: 'r1', role: 'authenticated' })
        return json({ message: 'Invalid token' }, 401)
      }
      if (url.pathname === '/rest/v1/users') {
        const uid = url.searchParams.get('id')?.slice(3)
        return json([{ role: uid === 'a1' ? 'admin' : 'resident', is_active: true }])
      }
      if (url.pathname === '/rest/v1/push_subscriptions') {
        return json([{ user_id: 'r1', endpoint: 'https://push.example/sub1', p256dh: 'k', auth: 'a', mode: 'webpush' }])
      }
      if (url.pathname === '/rest/v1/barangays') {
        return json({ name: 'Guinoyuran', captain: 'Capt. Reyes', contact_number: '+63 917 888 0001' })
      }
      if (url.pathname === '/rest/v1/alert_deliveries') {
        return json([])
      }
      if (url.pathname === '/webhook-sms' || url.pathname === '/webhook-push') {
        webhookHits.push({ path: url.pathname, body: JSON.parse(bodyStr || '{}') })
        return json({ sent: true })
      }
      return json([])
    })
  })

  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  const baseUrl = `http://127.0.0.1:${upstream.address().port}`
  const serverDir = fileURLToPath(new URL('../../backend/api', import.meta.url))
  const apiProcess = spawn(process.execPath, ['src/index.js'], {
    cwd: serverDir,
    env: {
      ...process.env,
      PORT: '0',
      SUPABASE_URL: baseUrl,
      SUPABASE_PUBLISHABLE_KEY: 'test-key',
      WEB_PUSH_PUBLIC_KEY: 'BTestPublicKey123',
      ALERT_SMS_WEBHOOK_URL: `${baseUrl}/webhook-sms`,
      WEB_PUSH_WEBHOOK_URL: `${baseUrl}/webhook-push`,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })

  try {
    const [msg] = await once(apiProcess.stdout, 'data')
    const port = msg.toString().match(/API listening on :(\d+)/)?.[1]
    const apiBase = `http://127.0.0.1:${port}`

    const cfg = await fetch(`${apiBase}/api/push/config`).then((r) => r.json())
    assert.equal(cfg.pushConfigured, true)
    assert.equal(cfg.smsConfigured, true)
    assert.equal(cfg.publicKey, 'BTestPublicKey123')

    const residentDeny = await fetch(`${apiBase}/api/alerts/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer resident-token' },
      body: JSON.stringify({ title: 'Test', barangay: 'Guinoyuran' }),
    })
    assert.equal(residentDeny.status, 403)

    const adminOk = await fetch(`${apiBase}/api/alerts/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        eventType: 'emergency_advisory',
        barangay: 'Guinoyuran',
        title: 'Emergency Feeder Outage',
        body: 'Crew en route',
        recipientUserIds: ['r1'],
      }),
    }).then((r) => r.json())

    assert.equal(adminOk.ok, true)
    assert.equal(adminOk.deliveries.length, 2)
    assert.equal(webhookHits.length, 2)
  } finally {
    apiProcess.kill()
    await new Promise((resolve) => upstream.close(resolve))
  }
})
