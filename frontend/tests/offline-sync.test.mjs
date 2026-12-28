import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import {
  createOfflineStorage,
  deserializePhotos,
  enqueueOfflineAction,
  isOfflineNetworkError,
  mergeStaffOfflineState,
  syncOfflineOutbox,
  toOfflinePendingReport,
} from '../src/lib/offlineQueue.js'
import {
  clearRememberedOfflineAccount,
  ensureOnlineSessionForSync,
  getResilientSession,
  readCachedSupabaseSession,
  saveRememberedOfflineAccount,
} from '../src/lib/offlineSession.js'

test('offline queue preserves full report details, photo attachments, user isolation, and timestamp', async () => {
  const storage = createOfflineStorage({ useMemory: true })
  const originalSubmittedAt = '2026-12-07T06:15:30.000Z'
  const sampleDataUrl = 'data:image/jpeg;base64,ZmFrZS1qcGVnLWJ5dGVz'

  const queued = await enqueueOfflineAction(
    {
      userId: 'resident-1',
      kind: 'resident_report',
      payload: {
        clientSubmissionId: '30000000-0000-4000-8000-000000000001',
        submittedAt: originalSubmittedAt,
        barangay: 'Guinoyuran',
        purok: 'Purok 4',
        pinnedLocation: 'Purok 4, Guinoyuran, Valencia City',
        landmark: 'Beside barangay hall',
        outageType: 'Transformer Issue',
        outageTypeId: 'transformer-issue',
        priority: 'high',
        startedTime: 'Dec 7, 2026, 2:10 PM',
        notes: 'Loud spark and smoke from pole transformer during brownout.',
        pin: { x: 50, y: 50 },
        pinSource: 'gps',
        coordinates: { latitude: 7.9055, longitude: 125.0912, accuracy: 12 },
        photos: [
          {
            id: 'photo-1',
            label: 'transformer.jpg',
            type: 'image/jpeg',
            kind: 'image',
            dataUrl: sampleDataUrl,
          },
        ],
      },
    },
    storage,
  )

  assert.match(queued.offlineReference, /^OFFLINE-/)
  assert.equal(queued.payload.submittedAt, originalSubmittedAt)
  assert.equal(queued.payload.submittedOffline, true)
  assert.equal(queued.payload.clientSubmissionId, '30000000-0000-4000-8000-000000000001')

  // Isolated per userId so switching accounts cannot leak or cross-submit reports
  const otherUserItems = await storage.listOutbox('resident-2')
  assert.equal(otherUserItems.length, 0)

  const pendingView = toOfflinePendingReport(queued)
  assert.equal(pendingView.isOfflinePending, true)
  assert.equal(pendingView.createdAt, originalSubmittedAt)
  assert.equal(pendingView.barangay, 'Guinoyuran')
  assert.equal(pendingView.purok, 'Purok 4')
  assert.equal(pendingView.notes, 'Loud spark and smoke from pole transformer during brownout.')

  const restoredPhotos = deserializePhotos(queued.payload.photos)
  assert.equal(restoredPhotos.length, 1)
  assert.equal(restoredPhotos[0].dataUrl, sampleDataUrl)
  assert.equal(restoredPhotos[0].label, 'transformer.jpg')
})

test('offline sync uploads FIFO with single-flight lock and keeps items safe across flaky network drops', async () => {
  const storage = createOfflineStorage({ useMemory: true })
  let online = false
  const deliveredPayloads = []

  await enqueueOfflineAction(
    {
      userId: 'user-a',
      kind: 'resident_report',
      payload: {
        clientSubmissionId: '40000000-0000-4000-8000-000000000001',
        submittedAt: '2026-12-07T07:00:00.000Z',
        barangay: 'Poblacion',
        outageType: 'Line Fault',
        outageTypeId: 'line-fault',
        priority: 'medium',
        startedTime: 'Dec 7, 2026, 3:00 PM',
        notes: 'Snapped service wire',
        pin: { x: 50, y: 50 },
        pinSource: 'manual',
        photos: [],
      },
    },
    storage,
  )

  await enqueueOfflineAction(
    {
      userId: 'user-a',
      kind: 'staff_arrival',
      payload: {
        reportId: 'PW-2026-0005',
        coords: { latitude: 7.9, longitude: 125.1, accuracy: 12 },
        destination: [7.9, 125.1],
        capturedAt: '2026-12-07T07:05:00.000Z',
      },
    },
    storage,
  )

  let callCount = 0
  const executors = {
    async addReport(payload) {
      callCount += 1
      if (callCount === 1) {
        const err = new TypeError('Failed to fetch')
        throw err
      }
      deliveredPayloads.push(payload)
      return { id: 'PW-2026-0099', barangay: payload.barangay }
    },
    async confirmArrivalCoords(payload) {
      deliveredPayloads.push(payload)
      return payload.capturedAt
    },
    async updateReportStatus() {
      return {}
    },
  }

  // While offline, nothing leaves the queue
  const offlineAttempt = await syncOfflineOutbox({
    userId: 'user-a',
    executors,
    storage,
    isOnline: () => online,
  })
  assert.equal(offlineAttempt.syncedCount, 0)
  assert.equal((await storage.listOutbox('user-a')).length, 2)

  // First online attempt hits transient network failure -> preserves items cleanly as pending
  online = true
  const flakyAttempt = await syncOfflineOutbox({
    userId: 'user-a',
    executors,
    storage,
    isOnline: () => online,
  })
  assert.equal(flakyAttempt.syncedCount, 0)
  const afterFlaky = await storage.listOutbox('user-a')
  assert.equal(afterFlaky.length, 2)
  assert.equal(afterFlaky[0].status, 'pending')

  // Concurrent second sync attempt deduplicates via single-flight lock and drains FIFO cleanly
  const [syncA, syncB] = await Promise.all([
    syncOfflineOutbox({ userId: 'user-a', executors, storage, isOnline: () => online }),
    syncOfflineOutbox({ userId: 'user-a', executors, storage, isOnline: () => online }),
  ])
  assert.equal(syncA, syncB)
  assert.equal(syncA.syncedCount, 2)
  assert.equal(deliveredPayloads.length, 2)
  assert.equal(deliveredPayloads[0].submittedAt, '2026-12-07T07:00:00.000Z')
  assert.equal(deliveredPayloads[0].notes, 'Snapped service wire')
  assert.equal(deliveredPayloads[1].reportId, 'PW-2026-0005')
  assert.equal((await storage.listOutbox('user-a')).length, 0)
})

test('network detector distinguishes offline failures from permanent server errors and merges staff offline state', () => {
  assert.equal(isOfflineNetworkError(new TypeError('Failed to fetch')), true)
  assert.equal(isOfflineNetworkError({ message: 'ERR_INTERNET_DISCONNECTED' }), true)
  assert.equal(isOfflineNetworkError({ message: 'ALREADY_REPORTED:PW-2026-0001' }), false)
  assert.equal(isOfflineNetworkError({ code: '42501', message: 'permission denied' }), false)

  const merged = mergeStaffOfflineState(
    [{ id: 'PW-1', stage: 'dispatched', tone: 'dispatched', status: 'Dispatched', progress: 3, staffArrivedAt: null }],
    [
      { kind: 'staff_arrival', status: 'pending', createdAt: '2026-12-07T08:00:00Z', payload: { reportId: 'PW-1', capturedAt: '2026-12-07T08:00:00Z' } },
      { kind: 'staff_status_update', status: 'pending', payload: { reference: 'PW-1', status: 'resolved', extra: { staffRemarks: 'Restored transformer' } } },
    ],
  )
  assert.equal(merged[0].hasPendingOfflineSync, true)
  assert.equal(merged[0].stage, 'resolved')
  assert.equal(merged[0].staffRemarks, 'Restored transformer')
})

test('SQL offline sync migration preserves original timestamp, enforces idempotency, and creates submission notifications', async () => {
  const db = new PGlite()
  const migration = await readFile(new URL('../../backend/database/migrations/offline_report_sync.sql', import.meta.url), 'utf8')
  const residentId = '00000000-0000-4000-8000-000000000011'
  const submissionUuid = '50000000-0000-4000-8000-000000000001'
  const originalOfflineTime = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()

  try {
    await db.exec(`
      create schema auth;
      create table auth.users(id uuid primary key);
      insert into auth.users values ('${residentId}');
      create sequence public.report_reference_seq;
      create table public.reports (
        id uuid primary key default gen_random_uuid(),
        reference text not null unique default ('PW-2026-' || lpad(nextval('public.report_reference_seq')::text, 4, '0')),
        user_id uuid not null,
        outage_type text not null,
        barangay text not null,
        notes text,
        created_at timestamptz not null default now()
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
    `)

    await db.exec(migration)

    // Offline-synced report retains exact original created_at (2 hours earlier) and notifies resident
    const inserted = await db.query(
      `insert into public.reports (user_id, outage_type, barangay, notes, created_at, client_submission_id, submitted_offline)
       values ($1, 'line-fault', 'Guinoyuran', 'Offline field test', $2::timestamptz, $3::uuid, true)
       returning reference, extract(epoch from (now() - created_at)) as age_seconds, submitted_offline`,
      [residentId, originalOfflineTime, submissionUuid],
    )
    assert.equal(inserted.rows[0].reference, 'PW-2026-0001')
    assert.ok(Number(inserted.rows[0].age_seconds) >= 7190, 'Original offline timestamp must be preserved accurately')
    assert.equal(inserted.rows[0].submitted_offline, true)

    const notifs = await db.query(`select title, body, report_reference from public.notifications where user_id = $1`, [residentId])
    assert.equal(notifs.rows.length, 1)
    assert.equal(notifs.rows[0].title, 'Offline report synced to Admin Portal')
    assert.equal(notifs.rows[0].report_reference, 'PW-2026-0001')

    // Re-submitting the exact same client_submission_id fails with unique violation 23505 (zero duplicate rows)
    await assert.rejects(
      db.query(
        `insert into public.reports (user_id, outage_type, barangay, notes, client_submission_id, submitted_offline)
         values ($1, 'line-fault', 'Guinoyuran', 'Offline field test', $2::uuid, true)`,
        [residentId, submissionUuid],
      ),
      /duplicate key|unique/i,
    )

    // Forged far-future created_at gets safely normalized to now()
    const forgedFuture = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()
    const clamped = await db.query(
      `insert into public.reports (user_id, outage_type, barangay, notes, created_at)
       values ($1, 'other', 'Poblacion', 'Future check', $2::timestamptz)
       returning extract(epoch from (created_at - now())) as skew_seconds`,
      [residentId, forgedFuture],
    )
    assert.ok(Number(clamped.rows[0].skew_seconds) <= 5, 'Future timestamps must be clamped safely to server now()')
  } finally {
    await db.close()
  }
})

test('offline session recovery preserves mobile resident access on expired JWT while blocking admin bypass', async () => {
  const prevWindow = globalThis.window
  const prevNavigator = globalThis.navigator
  const store = new Map()
  const storageApi = {
    get length() { return store.size },
    key: (i) => Array.from(store.keys())[i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, String(v)) },
    removeItem: (k) => { store.delete(k) },
  }

  let online = false
  globalThis.window = { localStorage: storageApi }
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { get onLine() { return online } },
  })

  try {
    const expiredResidentSession = {
      access_token: 'expired-jwt',
      refresh_token: 'ref-res-1',
      expires_at: Math.floor(Date.now() / 1000) - 3600,
      user: {
        id: 'res-uuid-1',
        email: 'resident@valencia.test',
        user_metadata: { role: 'resident', full_name: 'Maria Santos' },
      },
    }
    storageApi.setItem('sb-testref-auth-token', JSON.stringify(expiredResidentSession))

    const slowFailingClient = {
      auth: {
        async getSession() {
          throw new TypeError('Failed to fetch')
        },
        async refreshSession() {
          return {
            data: {
              session: {
                ...expiredResidentSession,
                access_token: 'fresh-jwt',
                expires_at: Math.floor(Date.now() / 1000) + 3600,
              },
            },
            error: null,
          }
        },
      },
    }

    // 1. Offline with expired JWT recovers instantaneously
    const offlineResult = await getResilientSession(slowFailingClient)
    assert.equal(offlineResult.fromOfflineCache, true)
    assert.equal(offlineResult.session?.user?.id, 'res-uuid-1')
    assert.equal(offlineResult.session?.isOfflineSession, true)

    // 2. Dead 4G (navigator.onLine true, getSession hangs > timeout) recovers without 26s stall
    online = true
    const hangingClient = {
      auth: {
        getSession: () => new Promise(() => {}),
      },
    }
    const deadDataResult = await getResilientSession(hangingClient, { timeoutMs: 40 })
    assert.equal(deadDataResult.fromOfflineCache, true)
    assert.equal(deadDataResult.session?.user?.id, 'res-uuid-1')

    // 3. Online sync preflight refreshes expired JWT using cached refresh_token
    const syncedSession = await ensureOnlineSessionForSync(slowFailingClient)
    assert.equal(syncedSession?.access_token, 'fresh-jwt')

    // 4. Admin session/account must NEVER unlock offline fallback
    clearRememberedOfflineAccount()
    const adminSession = {
      access_token: 'expired-admin',
      refresh_token: 'ref-admin',
      expires_at: Math.floor(Date.now() / 1000) - 3600,
      user: {
        id: 'adm-uuid-1',
        email: 'admin@valencia.test',
        user_metadata: { role: 'admin', full_name: 'Admin Elena' },
      },
    }
    storageApi.setItem('sb-testref-auth-token', JSON.stringify(adminSession))
    assert.equal(readCachedSupabaseSession(), null)
    assert.equal(saveRememberedOfflineAccount({ user: adminSession.user, role: 'admin' }), null)
    online = false
    const adminOffline = await getResilientSession(slowFailingClient)
    assert.equal(adminOffline.session, null)
  } finally {
    globalThis.window = prevWindow
    if (prevNavigator === undefined) delete globalThis.navigator
    else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNavigator })
  }
})
