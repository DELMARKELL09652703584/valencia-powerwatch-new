import assert from 'node:assert/strict'
import { chromium } from 'playwright'

process.env.VITE_SUPABASE_URL = 'https://stub.supabase.co'
process.env.VITE_SUPABASE_ANON_KEY = 'test-anon-key'
const { createServer } = await import('vite')
const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false } })
let browser
const staffId = '00000000-0000-4000-8000-000000000003'
const teamId = '20000000-0000-4000-8000-000000000001'
const reportId = '10000000-0000-4000-8000-000000000001'
const user = { id: staffId, email: 'staff@example.test', app_metadata: {}, user_metadata: { role: 'staff', full_name: 'Test Staff' }, aud: 'authenticated' }
let currentUser = user
const jwt = (object) => Buffer.from(JSON.stringify(object)).toString('base64url')
const session = { access_token: `${jwt({ alg: 'none' })}.${jwt({ sub: staffId, exp: Math.floor(Date.now() / 1000) + 3600 })}.test`, refresh_token: 'test', expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user }
let arrivedAt = null
let routeRequests = 0
let extraReport = null
let sharedLocation = null
let stopSharingCalls = 0
const statusUpdates = []
const report = { id: reportId, reference: 'PW-TEST-0001', user_id: '00000000-0000-4000-8000-000000000001', assigned_staff_id: staffId, assigned_team_id: teamId, outage_type: 'other', started_time: 'Today', barangay: 'Poblacion', landmark: 'Purok 1', pinned_location: 'Purok 1, Poblacion', pin_source: 'gps', latitude: 7.9, longitude: 125.1, accuracy: 10, photos: [{ path: 'test/photo.jpg', label: 'Test photo', kind: 'image' }], status: 'verified', priority: 'medium', notes: 'TEST ONLY', created_at: '2026-01-01T00:00:00Z' }

try {
  await server.listen()
  const base = `http://127.0.0.1:${server.httpServer.address().port}`
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_BROWSER_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_BROWSER_EXECUTABLE } : {}) })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 7.9008, longitude: 125.1, accuracy: 10 }, permissions: ['geolocation'] })
  await context.addInitScript((storedSession) => {
    if (!localStorage.getItem('sb-stub-auth-token')) localStorage.setItem('sb-stub-auth-token', JSON.stringify(storedSession))
  }, session)
  await context.route('https://stub.supabase.co/**', async (route) => {
    const url = new URL(route.request().url())
    const accept = route.request().headers().accept || ''
    const one = accept.includes('application/vnd.pgrst.object+json')
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const json = (value) => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(value) })
    if (url.pathname === '/auth/v1/user') return json(currentUser)
    if (url.pathname === '/rest/v1/users') {
      const row = { id: currentUser.id, role: currentUser.user_metadata.role, is_active: true, team_id: teamId, full_name: 'Test User', teams: { id: teamId, name: 'Team Alpha' }, notification_preferences: {} }
      return json(one ? row : [row])
    }
    if (url.pathname === '/rest/v1/reports') {
      if (route.request().method() === 'PATCH') { const payload = route.request().postDataJSON(); statusUpdates.push(payload); Object.assign(report, payload); return json(report) }
      return json(one ? report : [report, ...(extraReport ? [extraReport] : [])])
    }
    if (url.pathname === '/rest/v1/report_arrivals') return json(arrivedAt ? [{ report_id: reportId, arrived_at: arrivedAt }] : [])
    if (url.pathname === '/rest/v1/rpc/confirm_report_arrival') { arrivedAt = '2026-01-01T00:00:00Z'; return json(arrivedAt) }
    if (url.pathname === '/rest/v1/rpc/share_staff_navigation_for_report') { sharedLocation = route.request().postDataJSON(); return json(null) }
    if (url.pathname === '/rest/v1/rpc/stop_staff_navigation_sharing') { sharedLocation = null; stopSharingCalls += 1; return json(null) }
    if (url.pathname === '/rest/v1/rpc/admin_live_staff_locations') return json(sharedLocation ? [{ staff_id: staffId, staff_name: 'Test Staff', team_name: 'Team Alpha', report_reference: 'PW-TEST-0001', latitude: 7.9008, longitude: 125.1, accuracy_m: 10, updated_at: new Date().toISOString() }] : [])
    if (url.pathname === '/rest/v1/rpc/resident_live_staff_locations') return json(sharedLocation?.p_share_resident ? [{ latitude: 7.9008, longitude: 125.1, accuracy_m: 10, updated_at: new Date().toISOString() }] : [])
    if (url.pathname.includes('/storage/v1/object/sign/')) return json([{ path: 'test/photo.jpg', signedURL: '/object/sign/report-evidence/test/photo.jpg?token=test' }])
    return json([])
  })
  await context.route('https://router.project-osrm.org/**', (route) => {
    routeRequests += 1
    const step = { distance: 90, name: 'Test road', maneuver: { type: 'depart', location: [125.1, 7.9008] } }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: [
      { distance: 90, duration: 120, geometry: { coordinates: [[125.1, 7.9008], [125.1, 7.9]] }, legs: [{ steps: [step] }] },
      { distance: 110, duration: 180, geometry: { coordinates: [[125.1, 7.9008], [125.1002, 7.9004], [125.1, 7.9]] }, legs: [{ steps: [step] }] },
    ] }) })
  })
  await context.route('https://*.tile.openstreetmap.org/**', (route) => route.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${base}/staff/map?job=PW-TEST-0001`)
  await page.getByText('Report details', { exact: true }).waitFor({ timeout: 30000 })
  await page.getByText('Report details', { exact: true }).click()
  const details = page.locator('details')
  assert.match(await details.innerText(), /Purok 1, Poblacion/)
  assert.match(await details.innerText(), /TEST ONLY/)
  assert.match(await details.innerText(), /7\.9, 125\.1/)
  assert.ok(await details.locator('a[title="Test photo"]').count(), 'Report evidence is available on the map')
  await page.getByRole('button', { name: 'Navigate', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm arrival', exact: true }).waitFor()
  assert.equal(sharedLocation, null, 'Location is not shared before staff opts in')
  await page.getByRole('button', { name: 'Share live location with admin' }).click()
  await page.getByText('Live location shared with admin', { exact: true }).waitFor()
  assert.equal(sharedLocation.p_reference, 'PW-TEST-0001')
  assert.equal(sharedLocation.p_share_resident, false)
  await page.getByRole('checkbox', { name: /Also share my location/ }).check()
  await page.waitForTimeout(500)
  assert.equal(sharedLocation.p_share_resident, true)
  await page.getByRole('button', { name: 'Stop sharing with admin' }).click()
  await page.waitForFunction(() => document.querySelector('[aria-pressed="false"]'))
  await new Promise((resolve) => setTimeout(resolve, 250))
  assert.equal(sharedLocation, null)
  assert.ok(stopSharingCalls > 0)
  await page.getByText('Estimate only; live traffic is not included.').waitFor({ timeout: 30000 })
  assert.ok(routeRequests > 0, 'Driving directions were requested')
  await page.getByRole('button', { name: 'Alternative: 110 m · 3 min' }).click()
  await page.getByRole('button', { name: 'Alternative: 90 m · 2 min' }).waitFor()
  if (process.env.NAV_TEST_SCREENSHOT) await page.screenshot({ path: process.env.NAV_TEST_SCREENSHOT })
  await page.getByRole('button', { name: 'Confirm arrival', exact: true }).click()
  try {
    await page.getByRole('button', { name: 'Arrival confirmed', exact: true }).waitFor({ timeout: 20000 })
  } catch (error) {
    console.error('Navigation panel:', await page.locator('header').first().innerText())
    console.error('Browser errors:', errors)
    throw error
  }
  assert.ok(arrivedAt, 'Arrival was sent to the server')
  // An approximate barangay center can be routed to, but cannot confirm arrival.
  arrivedAt = null
  report.latitude = null
  report.longitude = null
  await page.goto(`${base}/staff/map?job=PW-TEST-0001`)
  await page.getByRole('button', { name: 'Navigate', exact: true }).click()
  await page.getByText('Arrival confirmation needs a reported location pin, not an approximate barangay center.').waitFor()
  assert.equal(await page.getByRole('button', { name: 'Confirm arrival', exact: true }).count(), 0)
  assert.equal(arrivedAt, null)
  await page.getByRole('button', { name: 'End', exact: true }).click()
  extraReport = { ...report, id: '10000000-0000-4000-8000-000000000002', reference: 'PW-TEST-0002' }
  await page.getByRole('button', { name: 'My jobs 2', exact: true }).waitFor({ timeout: 40000 })
  // Selecting a status must not save until the staff member finishes the form.
  extraReport = null
  await page.goto(`${base}/staff`)
  await page.getByRole('button', { name: 'Update status' }).click({ timeout: 30000 })
  if (process.env.UI_TEST_SCREENSHOT) { await page.waitForTimeout(500); await page.screenshot({ path: process.env.UI_TEST_SCREENSHOT }) }
  await page.getByRole('dialog').locator('input[type="file"]').setInputFiles({ name: 'proof.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('test') })
  assert.equal(await page.getByRole('button', { name: 'Save update' }).isDisabled(), true)
  await page.locator('#staff-remarks').fill('Inspecting the damaged line')
  assert.equal(await page.getByRole('button', { name: 'Save update' }).isEnabled(), true, 'Progress evidence can be saved with remarks')
  await page.getByRole('button', { name: 'Remove attachment 1' }).click()
  assert.equal(await page.getByRole('button', { name: 'Save update' }).isEnabled(), true)
  await page.getByRole('dialog').getByRole('button', { name: /Resolved/ }).click()
  assert.equal(statusUpdates.length, 0)
  await page.locator('#staff-remarks').fill('Test fix completed')
  await page.getByRole('button', { name: 'Save update' }).click()
  await page.waitForFunction(() => !document.querySelector('[aria-labelledby="home-status-title"]'))
  assert.equal(statusUpdates.at(-1).status, 'resolved')
  assert.equal(statusUpdates.at(-1).staff_remarks, 'Test fix completed')
  report.status = 'verified'
  await page.goto(`${base}/staff/jobs`)
  await page.getByRole('button', { name: 'Update status' }).first().click({ timeout: 30000 })
  const previousUpdates = statusUpdates.length
  await page.getByRole('dialog').getByRole('button', { name: /Resolved/ }).click()
  assert.equal(statusUpdates.length, previousUpdates)
  await page.getByRole('button', { name: 'Save update' }).click()
  await page.waitForFunction(() => !document.querySelector('[role="dialog"]'))
  assert.equal(statusUpdates.at(-1).status, 'resolved')
  report.status = 'verified'
  // Verify the same stored arrival is visible in the resident report detail.
  extraReport = null
  report.latitude = 7.9
  report.longitude = 125.1
  arrivedAt = '2026-01-01T00:00:00Z'
  currentUser = { ...user, id: report.user_id, user_metadata: { role: 'resident', full_name: 'Test Resident' } }
  await page.evaluate((newSession) => localStorage.setItem('sb-stub-auth-token', JSON.stringify(newSession)), { ...session, user: currentUser })
  await page.goto(`${base}/community/reports/PW-TEST-0001`)
  await page.getByText('A field staff member confirmed arrival at the reported pin.').waitFor({ timeout: 30000 })
  sharedLocation = { p_reference: 'PW-TEST-0001', p_share_resident: true }
  await page.getByRole('button', { name: 'View staff location and route' }).click()
  await page.getByText(/Staff location updated at/).waitFor({ timeout: 30000 })
  await page.getByText(/estimated, no live traffic/).waitFor({ timeout: 30000 })
  currentUser = { ...user, id: '00000000-0000-4000-8000-000000000006', user_metadata: { role: 'admin', full_name: 'Test Admin' } }
  await page.evaluate((newSession) => localStorage.setItem('sb-stub-auth-token', JSON.stringify(newSession)), { ...session, user: currentUser })
  await page.goto(`${base}/admin/reports`)
  const adminCards = page.getByLabel('Report list')
  await adminCards.waitFor({ timeout: 30000 })
  await page.getByLabel('Search reports').fill('not-an-incident')
  await page.locator('p:visible').filter({ hasText: 'No resident reports match your filters' }).waitFor()
  await page.getByLabel('Search reports').fill('PW-TEST-0001')
  await adminCards.getByText('PW-TEST-0001').waitFor()
  await page.getByLabel('Search reports').fill('')
  if (process.env.ADMIN_UI_SCREENSHOT) await page.screenshot({ path: process.env.ADMIN_UI_SCREENSHOT })
  await page.getByRole('button', { name: 'Review', exact: true }).click({ timeout: 30000 })
  await page.getByText('Staff confirmed arrival at the reported pin', { exact: false }).waitFor({ timeout: 30000 })
  const dialogBox = await page.getByRole('dialog').boundingBox()
  assert.ok(dialogBox && dialogBox.y >= 0 && dialogBox.y + dialogBox.height <= 844, 'Admin report dialog fits the mobile viewport')
  const focusControl = await page.getByTitle('Open in Google Maps').boundingBox()
  const closeControl = await page.locator('[data-slot="dialog-close"]').boundingBox()
  assert.ok(focusControl && closeControl && focusControl.x + focusControl.width <= closeControl.x, 'Map controls do not overlap the close button')
  if (process.env.ADMIN_DIALOG_SCREENSHOT) await page.screenshot({ path: process.env.ADMIN_DIALOG_SCREENSHOT })
  await page.locator('[data-slot="dialog-close"]').click()
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('columnheader', { name: 'Report ID' }).waitFor()
  await page.getByRole('row', { name: /PW-TEST-0001/ }).waitFor()
  // Verify Admin ReportReviewDialog renders Google-style route guidance & live monitor on desktop
  await page.getByRole('button', { name: 'Review', exact: true }).first().click({ timeout: 30000 })
  await page.getByText('Route Guidance & Monitor', { exact: true }).waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: 'Simulate route', exact: true }).waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: 'Simulate route', exact: true }).click()
  await page.getByRole('button', { name: 'Pause', exact: true }).waitFor({ timeout: 10000 })
  await page.locator('[data-slot="dialog-close"]').click()

  await page.setViewportSize({ width: 390, height: 844 })
  sharedLocation = { p_reference: 'PW-TEST-0001' }
  await page.goto(`${base}/admin/map`)
  await page.getByText('Staff sharing live location: 1').waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: /Test Staff · PW-TEST-0001/ }).click()
  await page.getByRole('button', { name: 'Route to PW-TEST-0001' }).click()
  await page.getByRole('region', { name: 'Route and monitor for PW-TEST-0001' }).waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: 'Simulate route', exact: true }).waitFor({ timeout: 30000 })
  assert.deepEqual(errors, [])
  console.log('Mobile navigation passed: details, evidence, GPS, route, automatic assignments and arrival in all three portals.')
} finally {
  await browser?.close()
  await server.close()
}
