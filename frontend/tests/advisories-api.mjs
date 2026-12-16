import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer as createViteServer } from 'vite'

const repo = fileURLToPath(new URL('../../', import.meta.url))
const roles = ['admin', 'resident', 'staff']
const makeUser = (role) => ({
  id: '00000000-0000-4000-8000-00000000000' + (roles.indexOf(role) + 1),
  email: role + '@powerwatch.example',
  app_metadata: {},
  user_metadata: { role, full_name: 'Test ' + role },
  aud: 'authenticated',
})
const users = Object.fromEntries(roles.map((role) => [role, makeUser(role)]))
const oldAdvisory = {
  id: '10000000-0000-4000-8000-000000000001',
  title: 'Routine transformer inspection',
  body: 'Crews are checking equipment.',
  barangay: 'Poblacion',
  category: 'maintenance',
  created_at: '2025-01-01T00:00:00Z',
  published_at: '2025-01-01T00:00:00Z',
}

let advisoryReads = 0
let upstreamUnavailable = false
let advisories = [oldAdvisory]
const database = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const token = req.headers.authorization?.replace(/^Bearer /, '')
  const user = users[token] ?? (token === 'disabled-admin' ? users.admin : null)
  const json = (value, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(value))
  }

  if (url.pathname === '/auth/v1/user') {
    return user ? json(user) : json({ message: 'Invalid session' }, 401)
  }
  if (url.pathname === '/rest/v1/users') {
    if (!user) return json({ message: 'Unauthorized' }, 401)
    if (url.searchParams.has('id')) {
      return json([{ role: user.user_metadata.role, is_active: token !== 'disabled-admin' }])
    }
    const role = url.searchParams.get('role')?.slice(3)
    return json([{ id: users[role].id, role, full_name: 'Test ' + role }])
  }
  if (url.pathname === '/rest/v1/announcements') {
    advisoryReads += 1
    assert.equal(url.searchParams.get('order'), 'published_at.desc')
    if (upstreamUnavailable) return json({ code: 'TEST_FAILURE', message: 'Database unavailable' }, 400)
    return json(advisories.toSorted((a, b) => b.published_at.localeCompare(a.published_at))
      .slice(0, Number(url.searchParams.get('limit'))))
  }
  return json([], 404)
})

const spawnApi = (databaseUrl) => spawn(process.execPath, ['src/index.js'], {
  cwd: resolve(repo, 'backend/api'),
  env: { ...process.env, PORT: '0', SUPABASE_URL: databaseUrl, SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const waitForApi = async (processHandle) => {
  const signal = AbortSignal.timeout(10000)
  const [message] = await Promise.race([
    once(processHandle.stdout, 'data', { signal }),
    once(processHandle, 'exit', { signal }).then(([code]) => { throw new Error('API exited with code ' + code) }),
  ])
  const port = message.toString().match(/API listening on :(\d+)/)?.[1]
  assert.ok(Number(port), 'Express reports the listening port')
  return 'http://127.0.0.1:' + port
}
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')

let apiProcess
let vite
let browser
try {
  database.listen(0, '127.0.0.1')
  await once(database, 'listening')
  apiProcess = spawnApi('http://127.0.0.1:' + database.address().port)
  const apiUrl = await waitForApi(apiProcess)

  const api = (path, token) => fetch(apiUrl + '/api/' + path, {
    signal: AbortSignal.timeout(10000),
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  })
  assert.deepEqual(await (await api('health')).json(), { ok: true })
  for (const invalid of ['0', '101', 'text', '1&limit=2']) {
    assert.equal((await api('announcements?limit=' + invalid)).status, 400)
  }
  const advisoryResponse = await api('announcements?limit=1')
  assert.equal(advisoryResponse.headers.get('access-control-allow-origin'), '*')
  assert.deepEqual(await advisoryResponse.json(), { announcements: [oldAdvisory] })
  assert.equal((await api('users?role=staff')).status, 401)
  assert.equal((await api('users?role=staff', 'bad-token')).status, 401)
  assert.equal((await api('users?role=staff', 'staff')).status, 403)
  assert.equal((await api('users?role=staff', 'disabled-admin')).status, 403)
  const directory = await api('users?role=staff', 'admin')
  assert.equal(directory.status, 200)
  assert.equal((await directory.json()).users[0].id, users.staff.id)
  console.log('Pass: Express health, advisory responses, limits, CORS, and admin-only directory')

  process.env.VITE_POWERWATCH_API_URL = apiUrl
  process.env.VITE_SUPABASE_URL = 'https://stub.supabase.co'
  process.env.VITE_SUPABASE_ANON_KEY = 'test-publishable-key'
  vite = await createViteServer({ server: { host: '127.0.0.1', port: 0 } })
  await vite.listen()
  const webUrl = 'http://127.0.0.1:' + vite.httpServer.address().port
  const executablePath = process.env.PLAYWRIGHT_BROWSER_EXECUTABLE
  browser = await chromium.launch({ headless: true, executablePath })

  let directAdvisoryReads = 0
  async function portalPage(role, path, viewport) {
    const context = await browser.newContext({ viewport })
    const user = users[role]
    const expiresAt = Math.floor(Date.now() / 1000) + 3600
    await context.addInitScript((session) => {
      localStorage.setItem('sb-stub-auth-token', JSON.stringify(session))
    }, {
      access_token: [encode({ alg: 'none' }), encode({ sub: user.id, exp: expiresAt }), 'stub'].join('.'),
      expires_at: expiresAt,
      refresh_token: 'stub',
      token_type: 'bearer',
      user,
    })
    await context.route('https://stub.supabase.co/**', (route) => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.pathname === '/auth/v1/user') return route.fulfill({ json: user })
      if (url.pathname === '/rest/v1/users') {
        const profile = { id: user.id, role, full_name: 'Test ' + role, is_active: true }
        return route.fulfill({ json: req.headers().accept?.includes('object+json') ? profile : [profile] })
      }
      if (url.pathname === '/rest/v1/announcements') {
        if (req.method() === 'POST') {
          assert.equal(role, 'admin')
          const publishedAt = new Date().toISOString()
          const published = {
            ...req.postDataJSON(),
            id: '10000000-0000-4000-8000-000000000002',
            created_at: publishedAt,
            published_at: publishedAt,
          }
          advisories = [published, ...advisories]
          return route.fulfill({ status: 201, json: published })
        }
        directAdvisoryReads += 1
        return route.fulfill({ json: advisories })
      }
      return route.fulfill({ json: [] })
    })
    const page = await context.newPage()
    await page.goto(webUrl + path)
    return page
  }

  const title = 'PowerWatch advisory integration check'
  const admin = await portalPage('admin', '/admin/announcements', { width: 1280, height: 900 })
  await admin.getByText(oldAdvisory.title, { exact: true }).waitFor()
  await admin.getByRole('button', { name: 'New Announcement', exact: true }).click()
  await admin.getByPlaceholder('Example: Scheduled maintenance in Brgy. Poblacion').fill(title)
  await admin.getByPlaceholder(/What residents need to know/).fill('Local smoke test advisory.')
  await admin.getByRole('button', { name: 'Publish announcement', exact: true }).click()
  await admin.getByText(title, { exact: true }).waitFor()
  assert.equal(advisories[0].title, title)

  const resident = await portalPage('resident', '/community/announcements', { width: 390, height: 844 })
  const staff = await portalPage('staff', '/staff/notifications', { width: 390, height: 844 })
  await resident.getByRole('heading', { name: title }).waitFor()
  await staff.getByText(title, { exact: true }).waitFor()
  assert.ok(advisoryReads >= 4)
  assert.equal(directAdvisoryReads, 0, 'All three portals read through Express')
  console.log('Pass: admin publishes an advisory, resident and staff see it on mobile through Express')

  upstreamUnavailable = true
  assert.equal((await api('announcements')).status, 502)
  await resident.reload()
  await resident.getByRole('heading', { name: title }).waitFor()
  assert.ok(directAdvisoryReads > 0)
  console.log('Pass: Resident Advisories falls back to Supabase when Express returns an error')
} finally {
  await browser?.close()
  await vite?.close()
  if (apiProcess && apiProcess.exitCode === null) {
    apiProcess.kill()
    await once(apiProcess, 'exit')
  }
  database.close()
}
