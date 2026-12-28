import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const clientDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const tempRoot = await realpath(os.tmpdir())
const tempDir = await mkdtemp(path.join(tempRoot, 'powerwatch-offline-'))
const buildDir = path.join(tempDir, 'dist')

const mimeTypes = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}

const server = http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname
    let file = path.resolve(buildDir, `.${pathname}`)
    if (!file.startsWith(`${buildDir}${path.sep}`)) throw new Error('Invalid path')
    try {
      if (!(await stat(file)).isFile()) throw new Error('Not a file')
    } catch {
      file = path.join(buildDir, 'index.html')
    }
    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})

let browser
const residentId = '00000000-0000-4000-8000-000000000001'
const staffId = '00000000-0000-4000-8000-000000000003'
const adminId = '00000000-0000-4000-8000-000000000006'
const teamId = '20000000-0000-4000-8000-000000000001'

const users = {
  [residentId]: {
    id: residentId,
    role: 'resident',
    is_active: true,
    full_name: 'Maria Santos',
    email: 'maria.santos@valencia.test',
    contact_number: '09171234567',
    address: 'Guinoyuran',
    team_id: null,
  },
  [staffId]: {
    id: staffId,
    role: 'staff',
    is_active: true,
    full_name: 'Lineman Carlo',
    email: 'carlo.staff@valencia.test',
    contact_number: '09175550101',
    address: 'Poblacion',
    team_id: teamId,
    teams: { id: teamId, name: 'Team Alpha' },
  },
  [adminId]: {
    id: adminId,
    role: 'admin',
    is_active: true,
    full_name: 'Dispatcher Elena',
    email: 'elena.admin@valencia.test',
    team_id: null,
  },
}

const makeSession = (userRow) => {
  const jwt = (object) => Buffer.from(JSON.stringify(object)).toString('base64url')
  const user = {
    id: userRow.id,
    email: userRow.email,
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: { role: userRow.role, full_name: userRow.full_name },
  }
  return {
    access_token: `${jwt({ alg: 'none' })}.${jwt({ sub: userRow.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.test`,
    refresh_token: 'test',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user,
  }
}

const onePixelPngBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZkAAAAASUVORK5CYII='

const reportsDb = [
  {
    id: '10000000-0000-4000-8000-000000000010',
    reference: 'PW-2026-0010',
    user_id: residentId,
    assigned_staff_id: staffId,
    assigned_team_id: teamId,
    outage_type: 'line-fault',
    started_time: 'Dec 7, 2026, 9:00 AM',
    barangay: 'Poblacion',
    purok: 'Purok 2',
    landmark: 'Corner public market',
    pinned_location: 'Poblacion, Valencia City',
    pin_source: 'gps',
    pin_x: 50,
    pin_y: 50,
    latitude: 7.9,
    longitude: 125.1,
    accuracy: 12,
    photos: [],
    status: 'verified',
    priority: 'medium',
    notes: 'Existing dispatch test report',
    created_at: '2026-12-07T01:00:00.000Z',
    updated_at: '2026-12-07T01:05:00.000Z',
  },
]
const arrivalsDb = []
const notificationsDb = []
const uploadedStorageObjects = []

let activeUser = users[residentId]
let failNextReportPosts = 0
let simulateNetworkDown = false

function setupRoutes(context) {
  return context.route('https://stub.supabase.co/**', async (route) => {
    if (simulateNetworkDown) {
      return route.abort('internetdisconnected')
    }
    const req = route.request()
    const url = new URL(req.url())
    const accept = req.headers().accept || ''
    const one = accept.includes('application/vnd.pgrst.object+json')
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const json = (value, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(value) })

    if (url.pathname === '/auth/v1/user') {
      return json({
        id: activeUser.id,
        email: activeUser.email,
        aud: 'authenticated',
        user_metadata: { role: activeUser.role, full_name: activeUser.full_name },
      })
    }

    if (url.pathname === '/auth/v1/token') {
      return json(makeSession(activeUser))
    }

    if (url.pathname === '/rest/v1/users') {
      const idFilter = url.searchParams.get('id')
      if (idFilter?.startsWith('eq.')) {
        const target = users[idFilter.slice(3)]
        return json(one ? target : target ? [target] : [])
      }
      const rows = Object.values(users)
      return json(one ? rows[0] : rows)
    }

    if (url.pathname === '/rest/v1/public_outage_map') {
      return json(
        reportsDb.map((r) => ({
          reference: r.reference,
          barangay: r.barangay,
          outage_type: r.outage_type,
          status: r.status,
          stage: r.status === 'resolved' ? 'resolved' : r.assigned_staff_id ? 'dispatched' : 'submitted',
          priority: r.priority,
          is_demo: false,
          created_at: r.created_at,
          updated_at: r.updated_at,
          latitude: r.latitude,
          longitude: r.longitude,
        })),
      )
    }

    if (url.pathname === '/rest/v1/reports') {
      if (req.method() === 'POST') {
        if (failNextReportPosts > 0) {
          failNextReportPosts -= 1
          return json({ message: 'Service Unavailable' }, 503)
        }
        const body = req.postDataJSON()
        const existing = body.client_submission_id
          ? reportsDb.find((r) => r.client_submission_id === body.client_submission_id)
          : null
        if (existing) {
          return json({ code: '23505', message: 'duplicate key value violates unique constraint' }, 409)
        }
        const nextNum = reportsDb.length + 11
        const created = {
          id: `10000000-0000-4000-8000-${String(nextNum).padStart(12, '0')}`,
          reference: `PW-2026-${String(nextNum).padStart(4, '0')}`,
          ...body,
          status: 'pending',
          created_at: body.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        reportsDb.unshift(created)
        notificationsDb.unshift({
          id: `notif-${nextNum}`,
          user_id: created.user_id,
          type: 'report_status',
          title: created.submitted_offline ? 'Offline report synced to Admin Portal' : 'Report submitted to Admin Portal',
          body: `${created.reference} (Brgy. ${created.barangay}) was uploaded cleanly.`,
          report_reference: created.reference,
          read_at: null,
          created_at: new Date().toISOString(),
        })
        return json(one ? created : [created], 201)
      }

      if (req.method() === 'PATCH') {
        const body = req.postDataJSON()
        const ref = url.searchParams.get('reference')?.replace(/^eq\./, '')
        const target = reportsDb.find((r) => r.reference === ref)
        if (!target) return json(null, 404)
        Object.assign(target, body, { updated_at: new Date().toISOString() })
        return json(one ? target : [target])
      }

      const clientSubFilter = url.searchParams.get('client_submission_id')
      if (clientSubFilter?.startsWith('eq.')) {
        const match = reportsDb.find((r) => r.client_submission_id === clientSubFilter.slice(3)) ?? null
        return json(one ? match : match ? [match] : [])
      }
      const orFilter = url.searchParams.get('or')
      if (orFilter) {
        const rows = reportsDb.filter((r) => r.assigned_staff_id === activeUser.id || (activeUser.team_id && r.assigned_team_id === activeUser.team_id))
        return json(one ? rows[0] ?? null : rows)
      }
      const userFilter = url.searchParams.get('user_id')
      if (userFilter?.startsWith('eq.')) {
        const rows = reportsDb.filter((r) => r.user_id === userFilter.slice(3))
        return json(one ? rows[0] ?? null : rows)
      }
      return json(one ? reportsDb[0] ?? null : reportsDb)
    }

    if (url.pathname === '/rest/v1/report_arrivals') return json(arrivalsDb)
    if (url.pathname === '/rest/v1/notifications') {
      const uid = url.searchParams.get('user_id')?.replace(/^eq\./, '')
      const matching = uid ? notificationsDb.filter((n) => n.user_id === uid) : notificationsDb
      if (req.headers().prefer?.includes('count=exact')) {
        const unread = matching.filter((n) => !n.read_at)
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { ...cors, 'content-range': `0-${Math.max(0, unread.length - 1)}/${unread.length}` },
          body: JSON.stringify(unread),
        })
      }
      return json(matching)
    }
    if (url.pathname.startsWith('/storage/v1/object/sign/')) {
      return json(
        uploadedStorageObjects.map((objectPath) => ({
          path: objectPath,
          signedURL: `/object/sign/report-evidence/${objectPath}?token=test`,
        })),
      )
    }
    if (url.pathname === '/storage/v1/object/report-evidence' && req.method() === 'DELETE') {
      const prefixes = req.postDataJSON()?.prefixes ?? []
      for (const prefix of prefixes) {
        const idx = uploadedStorageObjects.indexOf(prefix)
        if (idx !== -1) uploadedStorageObjects.splice(idx, 1)
      }
      return json(prefixes.map((name) => ({ name })))
    }
    if (url.pathname.startsWith('/storage/v1/object/report-evidence/')) {
      const objectPath = url.pathname.replace('/storage/v1/object/report-evidence/', '')
      uploadedStorageObjects.push(objectPath)
      return json({ Key: `report-evidence/${objectPath}` })
    }
    if (url.pathname === '/rest/v1/rpc/confirm_report_arrival') {
      const args = req.postDataJSON()
      const arrivedAt = new Date().toISOString()
      const target = reportsDb.find((r) => r.reference === args.p_reference)
      if (target) arrivalsDb.push({ report_id: target.id, arrived_at: arrivedAt })
      return json(arrivedAt)
    }
    if (url.pathname === '/rest/v1/rpc/stop_staff_navigation_sharing') return json(null)
    return json([])
  })
}

try {
  const buildResult = spawnSync(
    process.execPath,
    [path.join(clientDir, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', buildDir],
    {
      cwd: clientDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        VITE_SUPABASE_URL: 'https://stub.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'test-anon-key',
      },
    },
  )
  if (buildResult.status !== 0) throw new Error('Production build for offline E2E failed')

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_BROWSER_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_BROWSER_EXECUTABLE }
      : {}),
  })

  // =========================================================================
  // 1. RESIDENT OFFLINE SUBMISSION -> PERSISTENT RELOAD -> AUTO-SYNC -> ADMIN
  // =========================================================================
  const residentContext = await browser.newContext({
    viewport: { width: 375, height: 667 },
    geolocation: { latitude: 7.91, longitude: 125.101, accuracy: 10 },
    permissions: ['geolocation'],
  })
  const residentSession = makeSession(users[residentId])
  await residentContext.addInitScript((storedSession) => {
    if (!localStorage.getItem('sb-stub-auth-token') && !localStorage.getItem('pw:test-skip-seed')) {
      localStorage.setItem('sb-stub-auth-token', JSON.stringify(storedSession))
    }
  }, residentSession)
  await setupRoutes(residentContext)
  await residentContext.route('https://nominatim.openstreetmap.org/**', (route) => route.abort())
  await residentContext.route('https://*.tile.openstreetmap.org/**', (route) => route.abort())

  const page = await residentContext.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))

  // Seed live session and activate real PWA service worker offline cache
  try {
    await page.goto(`${base}/community`)
    await page.getByText('Power updates', { exact: true }).waitFor({ timeout: 30000 })
    await page.goto(`${base}/community/reports`)
    await page.getByText('PW-2026-0010').waitFor({ timeout: 30000 })
  } catch (err) {
    console.error('DEBUG URL:', page.url(), 'BODY:', await page.locator('body').innerText().catch(() => ''), 'ERRORS:', errors)
    throw err
  }
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 })

  // Verify PWA cold launch at /login with EXPIRED JWT + OFFLINE recovers resident portal fast (like Messenger)
  simulateNetworkDown = true
  await residentContext.setOffline(true)
  await page.evaluate(() => {
    const raw = localStorage.getItem('sb-stub-auth-token')
    const parsed = JSON.parse(raw)
    parsed.expires_at = Math.floor(Date.now() / 1000) - 7200
    localStorage.setItem('sb-stub-auth-token', JSON.stringify(parsed))
  })
  const offlineOpenStart = Date.now()
  await page.goto(`${base}/login`)
  await page.getByText('Power updates', { exact: true }).waitFor({ timeout: 10000 })
  assert.ok(Date.now() - offlineOpenStart < 10000, 'Offline app open with expired JWT must not block')

  // Verify Messenger-like navigation across all resident screens while completely offline
  await page.getByRole('link', { name: 'Reports', exact: true }).click()
  await page.getByText('PW-2026-0010').waitFor({ timeout: 10000 })
  await page.getByRole('link', { name: 'Map', exact: true }).click()
  await page.getByLabel('Search barangay or place').waitFor({ timeout: 10000 })
  await page.getByRole('link', { name: 'Profile', exact: true }).click()
  await page.getByText('Maria Santos').waitFor({ timeout: 10000 })

  // Verify remembered-account offline unlock from /login & intact cached auth illustration
  await page.evaluate(() => {
    localStorage.setItem('pw:test-skip-seed', '1')
    localStorage.removeItem('sb-stub-auth-token')
    localStorage.removeItem('pw:offline-unlock-user')
    const raw = localStorage.getItem('pw:remembered-offline-account')
    if (raw) {
      const parsed = JSON.parse(raw)
      parsed.autoResume = false
      localStorage.setItem('pw:remembered-offline-account', JSON.stringify(parsed))
    }
  })
  await page.goto(`${base}/login`)
  const authImgLoaded = await page.getByAltText('Power transmission tower with a lightning bolt').evaluate(
    (img) => img.complete && img.naturalWidth > 0,
  )
  assert.equal(authImgLoaded, true, 'Auth illustration must load offline from SW cache')
  await page.getByRole('button', { name: /Continue offline as Maria Santos/i }).click()
  await page.getByText('Power updates', { exact: true }).waitFor({ timeout: 10000 })

  // Restore expired resident token and navigate to Report Submission while still offline
  await page.evaluate((storedSession) => {
    localStorage.removeItem('pw:test-skip-seed')
    const expired = { ...storedSession, expires_at: Math.floor(Date.now() / 1000) - 7200 }
    localStorage.setItem('sb-stub-auth-token', JSON.stringify(expired))
  }, residentSession)
  await page.goto(`${base}/community/reports/new`)
  await page.getByText('Offline mode', { exact: true }).waitFor({ timeout: 15000 })

  // Attach evidence image on Step 1
  const fileInput = page.locator('input[type="file"][accept="image/*,video/*"]')
  await fileInput.setInputFiles({
    name: 'pole-damage.png',
    mimeType: 'image/png',
    buffer: Buffer.from(onePixelPngBase64, 'base64'),
  })
  await page.getByAltText('pole-damage.png').waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // Fill Step 2 Details
  await page.locator('select').first().selectOption('transformer-issue')
  await page.locator('select').nth(1).selectOption('high')
  await page.getByLabel('Sparks or smoke').check()
  await page.getByLabel('Flickering lights').check()
  await page.locator('textarea').fill('Transformer sparking heavily during zero cell signal in Guinoyuran')
  await page.getByRole('button', { name: 'Next', exact: true }).click()

  // Fill Step 3 Location using a fresh device GPS fix while reverse-geocoding is offline.
  await page.locator('.leaflet-container').waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Use my current location', exact: true }).click()
  await page.getByText('GPS active', { exact: true }).waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Expand map' }).click()
  await page.getByText('Pin: 7.91000, 125.10100', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Close expanded map' }).click()
  await page.locator('#report-barangay').selectOption('Guinoyuran')
  await page.locator('#report-purok').fill('Purok 4')
  await page.locator('#report-landmark').fill('Beside Guinoyuran Barangay Hall')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByText('Purok 4', { exact: true }).waitFor()

  // Submit offline on Step 4
  const beforeSubmitMs = Date.now()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Submit report', exact: true }).click()

  // Step 5 immediately confirms offline queue + temporary reference
  await page.getByText('Saved offline on your device', { exact: true }).waitFor({ timeout: 10000 })
  const offlineRefText = await page.getByText(/Queued offline: OFFLINE-/).textContent()
  const offlineRef = offlineRefText.match(/OFFLINE-[A-Z0-9]+/)?.[0]
  assert.ok(offlineRef, 'Expected OFFLINE- reference badge')

  // Verify My Reports shows queued report with "Pending sync", full detail + photo view offline, and survives reload
  await page.getByRole('link', { name: 'View queued reports', exact: true }).click()
  await page.getByText(offlineRef).waitFor({ timeout: 15000 })
  await page.getByText('Pending sync', { exact: true }).waitFor()
  await page.locator(`a[href="/community/reports/${offlineRef}"]`).click()
  await page.getByText('Purok 4', { exact: true }).waitFor()
  await page.getByText('Beside Guinoyuran Barangay Hall').waitFor({ timeout: 10000 })
  await page.getByText('Transformer sparking heavily during zero cell signal in Guinoyuran').waitFor()
  const detailImgLoaded = await page.locator('img').evaluateAll((imgs) =>
    imgs.some((img) => (img.getAttribute('src') || '').startsWith('data:image/') && img.complete && img.naturalWidth > 0),
  )
  assert.equal(detailImgLoaded, true, 'Offline report detail must preserve attached photo offline')
  await page.reload()
  await page.getByText(offlineRef).waitFor({ timeout: 15000 })
  await page.goto(`${base}/community/reports`)
  await page.getByText(offlineRef).waitFor({ timeout: 15000 })
  await page.getByText('PW-2026-0010').waitFor()

  // Verify Notifications page lists pending sync notification while offline
  await page.goto(`${base}/community/notifications`)
  await page.getByText('Report pending synchronization', { exact: true }).waitFor({ timeout: 15000 })

  // Simulate first upload returning transient HTTP 503 -> app must automatically retry without manual intervention
  failNextReportPosts = 1
  simulateNetworkDown = false
  await residentContext.setOffline(false)
  await page.getByText('Offline report synced to Admin Portal', { exact: true }).waitFor({ timeout: 25000 })

  assert.equal(reportsDb.length, 2, 'Exactly 1 new report should be created after auto-sync (no duplicates)')
  const syncedReport = reportsDb.find((r) => r.outage_type === 'transformer-issue')
  assert.ok(syncedReport, 'Synced report must exist in reports table')
  assert.equal(syncedReport.user_id, residentId)
  assert.equal(syncedReport.barangay, 'Guinoyuran')
  assert.equal(syncedReport.purok, 'Purok 4')
  assert.equal(syncedReport.landmark, 'Beside Guinoyuran Barangay Hall')
  assert.equal(syncedReport.latitude, 7.91)
  assert.equal(syncedReport.longitude, 125.101)
  assert.equal(syncedReport.accuracy, 10)
  assert.equal(syncedReport.notes, 'Transformer sparking heavily during zero cell signal in Guinoyuran')
  assert.equal(syncedReport.priority, 'high')
  assert.deepEqual(syncedReport.issue_tags, ['sparks', 'flickering'])
  assert.equal(syncedReport.submitted_offline, true)
  assert.ok(syncedReport.client_submission_id, 'client_submission_id idempotency key must be sent')
  assert.equal(syncedReport.photos.length, 1, 'Attached photo must be uploaded and linked')
  assert.equal(uploadedStorageObjects.length, 1, 'Photo must upload once to Supabase Storage')
  const syncedCreatedMs = Date.parse(syncedReport.created_at)
  assert.ok(
    syncedCreatedMs >= beforeSubmitMs - 5000 && syncedCreatedMs <= Date.now(),
    'Original offline submission timestamp must be preserved',
  )

  // Verify My Reports now lists synced live reference and cleared OFFLINE- entry
  await page.goto(`${base}/community/reports`)
  await page.getByText(syncedReport.reference).waitFor({ timeout: 15000 })
  assert.equal(await page.getByText(offlineRef).count(), 0)
  await residentContext.close()

  // =========================================================================
  // 2. ADMIN PORTAL SEES EXACT TRANSMITTED REPORT DATA
  // =========================================================================
  activeUser = users[adminId]
  const adminContext = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  const adminSession = makeSession(users[adminId])
  await adminContext.addInitScript((storedSession) => {
    if (!localStorage.getItem('sb-stub-auth-token')) {
      localStorage.setItem('sb-stub-auth-token', JSON.stringify(storedSession))
    }
  }, adminSession)
  await setupRoutes(adminContext)
  await adminContext.route('https://*.tile.openstreetmap.org/**', (route) => route.abort())

  const adminPage = await adminContext.newPage()
  adminPage.on('pageerror', (err) => errors.push(err.message))
  await adminPage.goto(`${base}/admin/reports`)
  await adminPage.getByRole('cell', { name: syncedReport.reference }).waitFor({ timeout: 20000 })
  await adminPage.getByRole('button', { name: 'Review' }).first().click()
  const dialog = adminPage.getByRole('dialog')
  await dialog.getByText('Maria Santos').waitFor()
  await dialog.getByText('Purok 4', { exact: true }).waitFor()
  await dialog.getByText('Beside Guinoyuran Barangay Hall').waitFor()
  await dialog.getByText('Transformer sparking heavily during zero cell signal in Guinoyuran').waitFor()
  await adminContext.close()

  // =========================================================================
  // 3. STAFF OFFLINE JOB RESOLUTION QUEUE & AUTO-SYNC
  // =========================================================================
  activeUser = users[staffId]
  const staffContext = await browser.newContext({ viewport: { width: 375, height: 667 } })
  const staffSession = makeSession(users[staffId])
  await staffContext.addInitScript((storedSession) => {
    if (!localStorage.getItem('sb-stub-auth-token')) {
      localStorage.setItem('sb-stub-auth-token', JSON.stringify(storedSession))
    }
  }, staffSession)
  await setupRoutes(staffContext)
  await staffContext.route('https://*.tile.openstreetmap.org/**', (route) => route.abort())

  const staffPage = await staffContext.newPage()
  staffPage.on('pageerror', (err) => errors.push(err.message))
  await staffPage.goto(`${base}/staff/map?job=PW-2026-0010`)
  await staffPage.getByText('Report details', { exact: true }).waitFor({ timeout: 20000 })
  await staffPage.getByText('Report details', { exact: true }).click()
  await staffPage.locator('details').getByText('Purok / sitio: Purok 2', { exact: true }).waitFor()
  await staffPage.locator('details').getByText('Coordinates: 7.9, 125.1', { exact: true }).waitFor()
  await staffPage.goto(`${base}/staff`)
  await staffPage.getByText('PW-2026-0010').waitFor({ timeout: 20000 })
  await staffPage.evaluate(() => navigator.serviceWorker.ready)
  await staffPage.reload()
  await staffPage.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 })

  // Verify Staff offline cold launch with expired JWT -> auto-enters /staff & navigates all staff screens offline
  simulateNetworkDown = true
  await staffContext.setOffline(true)
  await staffPage.evaluate(() => {
    const raw = localStorage.getItem('sb-stub-auth-token')
    const parsed = JSON.parse(raw)
    parsed.expires_at = Math.floor(Date.now() / 1000) - 7200
    localStorage.setItem('sb-stub-auth-token', JSON.stringify(parsed))
  })
  await staffPage.goto(`${base}/login`)
  await staffPage.getByText('PW-2026-0010').waitFor({ timeout: 10000 })
  await staffPage.getByRole('link', { name: 'Map', exact: true }).click()
  await staffPage.getByRole('button', { name: /My jobs/i }).waitFor({ timeout: 10000 })
  await staffPage.goto(`${base}/staff/notifications`)
  await staffPage.getByText('Notifications', { exact: true }).first().waitFor({ timeout: 10000 })
  await staffPage.goto(`${base}/staff/profile`)
  await staffPage.getByText('Lineman Carlo').waitFor({ timeout: 10000 })
  await staffPage.getByRole('link', { name: 'Jobs', exact: true }).click()
  await staffPage.getByText('PW-2026-0010').waitFor({ timeout: 10000 })

  await staffPage.getByRole('button', { name: 'Update status', exact: true }).first().click()
  const staffModal = staffPage.getByRole('dialog')
  await staffModal.locator('textarea').fill('Fuse link replaced in field while offline')
  await staffModal.getByRole('button', { name: /Resolved/ }).click()
  await staffModal.getByRole('button', { name: /Save update/i }).click()

  await staffPage.getByText(/1 update saved on this device/).waitFor({ timeout: 10000 })
  await staffPage.getByRole('button', { name: /Resolved\s*1/ }).click()
  await staffPage.getByText('Pending sync', { exact: true }).waitFor({ timeout: 10000 })
  simulateNetworkDown = false
  await staffContext.setOffline(false)
  await staffPage.getByText('Offline updates synced', { exact: true }).waitFor({ timeout: 20000 })
  const updatedJob = reportsDb.find((r) => r.reference === 'PW-2026-0010')
  assert.equal(updatedJob.status, 'resolved')
  assert.equal(updatedJob.staff_remarks, 'Fuse link replaced in field while offline')

  assert.deepEqual(errors, [])
  await staffContext.close()
  console.log('Offline E2E test passed: resident offline submit -> SW+IndexedDB persistence -> auto-sync -> Admin exact data -> notification -> staff offline resolution.')
} finally {
  await browser?.close()
  if (server.listening) await new Promise((resolve) => server.close(resolve))
  const target = await realpath(tempDir)
  const rel = path.relative(tempRoot, target)
  if (!rel.startsWith('powerwatch-offline-') || rel.includes(path.sep)) throw new Error('Unexpected temp directory')
  await rm(target, { recursive: true, force: true })
}
