import assert from 'node:assert/strict'
import { chromium } from 'playwright'

process.env.VITE_SUPABASE_URL = 'https://stub.supabase.co'
process.env.VITE_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.VITE_POWERWATCH_API_URL = ''
const { createServer } = await import('vite')
const vite = await createServer({ server: { host: '127.0.0.1', port: 0 } })
let browser
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const now = new Date().toISOString()
const incident = { id: id(4), reference: 'PW-TEST-0001', user_id: id(1), master_reference: null, status: 'pending', barangay: 'Poblacion', pin_source: 'gps', latitude: 7.9, longitude: 125.1, created_at: now, updated_at: now, photos: [], outage_type: 'other', priority: 'high' }
const other = { ...incident, id: id(5), reference: 'PW-TEST-0002' }
const crews = [6, 7].map(n => ({ id: id(n), name: 'Crew ' + n, status: 'available', is_demo: false }))
const orders = []
let selfie
let draft
let progress
let flag
let publishing = 'false'
let current
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

try {
  await vite.listen()
  const base = 'http://127.0.0.1:' + vite.httpServer.address().port
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_BROWSER_EXECUTABLE || undefined })
  const errors = []
  async function portal(role, n) {
    current = { id: id(n), email: role + '@test.local', aud: 'authenticated', app_metadata: {}, user_metadata: { role, full_name: role } }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url')
    const exp = Math.floor(Date.now() / 1000) + 3600
    await context.addInitScript(session => localStorage.setItem('sb-stub-auth-token', JSON.stringify(session)),
      { user: current, access_token: encode({ alg: 'none' }) + '.' + encode({ sub: current.id, exp }) + '.test', refresh_token: 'test', expires_at: exp, token_type: 'bearer' })
    await context.route('https://**/*', async route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.hostname !== 'stub.supabase.co') return route.abort()
      const path = url.pathname
      const one = req.headers().accept?.includes('vnd.pgrst.object')
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
      const json = data => route.fulfill({ status: 200, headers, json: data })
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (path === '/auth/v1/user') return json(current)
      if (req.method() === 'POST' && path.includes('/storage/v1/object/sign/')) return json({ signedURL: '/object/sign/selfie?token=test' })
      if (path.endsWith('/sign/selfie')) return route.fulfill({ contentType: 'image/png', headers, body: png })
      if (path.includes('/storage/')) return json({ Key: 'stub' })
      const payload = req.method() === 'POST' ? req.postDataJSON() : {}
      if (path.endsWith('/users')) {
        const user = { ...current, role, is_active: true, full_name: role, notification_preferences: {}, team_id: id(7) }
        const staffRows = [
          { id: id(3), email: 'staff1@test.local', full_name: 'Tech One', role: 'staff', is_active: true, notification_preferences: {} },
          { id: id(9), email: 'staff2@test.local', full_name: 'Tech Two', role: 'staff', is_active: true, notification_preferences: {} },
        ]
        return json(one ? user : url.searchParams.get('role') === 'eq.resident'
          ? [{ id: id(1), email: 'resident@test.local', full_name: 'Resident' }]
          : url.searchParams.get('role') === 'eq.staff'
            ? staffRows
            : [user, ...staffRows])
      }
      if (path.endsWith('/resident_verifications')) {
        if (req.method() === 'POST') selfie = { ...payload, status: 'pending', id: id(8) }
        return json(selfie ? [selfie] : [])
      }
      if (path.endsWith('/review_resident')) { selfie.status = payload.p_approve ? 'verified' : 'rejected'; return json(null) }
      if (path.endsWith('/resident_reviews')) {
        if (req.method() === 'POST') flag = { ...payload, id: id(14), created_at: now }
        return json(flag ? [flag] : [])
      }
      if (path.endsWith('/system_settings')) {
        if (req.method() === 'PATCH') publishing = req.postDataJSON().value
        return json(one ? { value: publishing } : [{ value: publishing }])
      }
      if (path.endsWith('/barangays')) return json([{name:'Poblacion',code:'p'}, {name:'Lumbo',code:'l'}])
      if (path.endsWith('/resident_repair_activity')) return json({
        orders, updates: [{ id:id(15), order_id: progress.p_order, remarks: progress.p_remarks, created_at: now, evidence: [] }],
      })
      if (path.endsWith('/reports')) return json(one ? incident : role === 'staff' || role === 'resident' ? [incident] : [incident, other])
      if (path.endsWith('/teams')) return json(crews)
      if (path.endsWith('/verify_incident')) {
        assert.deepEqual(payload.p_related, [other.reference])
        incident.status = 'verified'
        other.master_reference = incident.reference
        return json(incident)
      }
      if (path.endsWith('/job_orders')) return json(role === 'staff' ? orders.slice(1) : orders)
      if (path.endsWith('/save_repair_orders')) {
        incident.assigned_team_id = payload.p_orders.find(row => row.team_id)?.team_id || null
        incident.assigned_staff_id = payload.p_orders.find(row => row.staff_id)?.staff_id || null
        orders.splice(0, orders.length, ...payload.p_orders.map((row, i) => ({ ...row, state: 'assigned', id: id(10 + i), report_id: incident.id, order_number: i + 1 })))
        draft = { id: id(12), reference: incident.reference, stage: 'dispatched', barangay: 'Poblacion' }
        return json(incident)
      }
      if (path.endsWith('/incident_drafts')) return json(draft ? [draft] : [])
      if (path.endsWith('/decide_advisory')) {
        assert.equal(payload.p_publish,true)
        assert.match(payload.p_body,/dispatched/)
        draft = null
        return json({ id: id(13), title: payload.p_title, body: payload.p_body, published_at: now, category: 'advisory' })
      }
      if (path.endsWith('/record_repair_update')) { progress = payload; return json(incident) }
      return json([])
    })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    page.on('pageerror', e => { console.error(e.message); errors.push(e.message) })
    return page
  }
  const resident = await portal('resident', 1)
  await resident.goto(base + '/community/profile')
  await resident.locator('input[name="selfie"]').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: png })
  await resident.getByText('Submit selfie', { exact: true }).click()
  await resident.getByText('Awaiting selfie review').waitFor()
  await resident.close()
  const admin = await portal('admin', 2)
  await admin.goto(base + '/admin/residents')
  await admin.getByText('Review selfie').click()
  await admin.getByText('Approve selfie').click()
  await admin.getByText('Selfie approved').waitFor()
  await admin.getByText(/Review history/).click()
  await admin.getByLabel('Reason for review decision').fill('Please check the pin')
  await admin.getByText('Flag for review', {exact:true}).click()
  await admin.getByText(/Flagged for review/).first().waitFor()
  await admin.goto(base + '/admin/reports')
  await admin.getByRole('button', { name: 'Review', exact: true }).first().click()
  const dialog = admin.getByRole('dialog')
  await dialog.getByRole('checkbox', { name: /PW-TEST-0002/ }).check()
  await dialog.getByText('Verify and link (1)').click()
  await dialog.getByText('Assign field teams').click()
  await dialog.getByRole('checkbox', { name: /Crew 6/ }).check()
  await dialog.getByRole('checkbox', { name: /Crew 7/ }).check()
  await dialog.getByLabel('Start (PHT)').nth(1).fill('2027-01-01T08:00')
  await dialog.getByLabel('End (PHT)').nth(1).fill('2027-01-01T10:00')
  await dialog.getByText('Save team assignments').click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(orders.length,2)
  assert.match(orders[1].starts_at,/08:00:00\+08:00/)
  await admin.getByRole('button', { name: 'Review', exact: true }).first().click()
  await dialog.getByText('Assign technicians instead').click()
  await dialog.getByRole('button', { name: 'Select all' }).click()
  await dialog.getByText('Save technician assignments').click()
  await dialog.waitFor({state:'hidden'})
  assert.deepEqual(orders.map(o => o.staff_id), [id(3), id(9)])
  await admin.getByRole('button', { name: 'Review', exact: true }).first().click()
  await dialog.getByText('Assign field teams').click()
  await dialog.getByRole('checkbox', { name: /Crew 6/ }).check()
  await dialog.getByRole('checkbox', { name: /Crew 7/ }).check()
  await dialog.getByLabel('Start (PHT)').nth(1).fill('2027-01-01T08:00')
  await dialog.getByLabel('End (PHT)').nth(1).fill('2027-01-01T10:00')
  await dialog.getByText('Save team assignments').click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(orders.length,2)
  await admin.goto(base + '/admin/announcements')
  await admin.getByRole('switch', { name: 'Automatically publish incident updates' }).check()
  await admin.getByText(/New updates publish/).waitFor()
  assert.equal(publishing, 'true')
  await admin.getByText('Review draft').click()
  await admin.getByText('Publish announcement', { exact: true }).click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(draft,null)
  for (const [path,button] of [['announcements','New Announcement'],['schedules','New Schedule']]) {
    await admin.goto(base + '/admin/' + path)
    await admin.getByRole('button',{name:button}).first().click()
    await dialog.locator('summary').filter({ hasText:'All barangays' }).click()
    await dialog.getByRole('checkbox',{name:'Poblacion'}).check()
    await dialog.getByRole('checkbox',{name:'Lumbo'}).check()
    await dialog.locator('summary').filter({ hasText:'Poblacion, Lumbo' }).waitFor()
  }
  await admin.close()
  const staff = await portal('staff', 3)
  await staff.goto(base + '/staff/jobs')
  await staff.getByText('Work order #2', {exact:false}).first().waitFor()
  await staff.getByRole('button', { name: 'Update status' }).first().click()
  await staff.locator('#staff-remarks').fill('Crew clearing debris')
  await staff.locator('input[type=file]').setInputFiles({ name:'test.png', mimeType:'image/png', buffer:png })
  await staff.getByText('Save update').click()
  await staff.getByRole('dialog').waitFor({state:'hidden'})
  assert.equal(progress.p_order,orders[1].id)
  assert.equal(progress.p_finished,false)
  assert.equal(progress.p_files.length,1)
  const viewer = await portal('resident', 1)
  await viewer.goto(base + '/community/reports/' + incident.reference)
  await viewer.getByText('Crew clearing debris').first().waitFor()
  await viewer.getByText('Work order #2', { exact:true }).first().waitFor()
  assert.deepEqual(errors,[])
  console.log('Panel flows passed on mobile. Identity review, trust flag, consolidation, two crews, scheduling, publication settings, multiple areas, evidence and resident tracking.')
} finally {
  await browser?.close()
  await vite.close()
}
