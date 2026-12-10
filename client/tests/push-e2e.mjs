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
const tempDir = await mkdtemp(path.join(tempRoot, 'powerwatch-push-'))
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
const residentUser = {
  id: residentId,
  role: 'resident',
  is_active: true,
  full_name: 'Maria Santos',
  email: 'maria.santos@valencia.test',
  address: 'Guinoyuran',
  notification_preferences: { outageAlerts: true, reportStatusUpdates: true, scheduledReminders: false },
}

const makeSession = () => {
  const jwt = (object) => Buffer.from(JSON.stringify(object)).toString('base64url')
  const user = {
    id: residentId,
    email: residentUser.email,
    aud: 'authenticated',
    user_metadata: { role: 'resident', full_name: residentUser.full_name },
  }
  return {
    access_token: `${jwt({ alg: 'none' })}.${jwt({ sub: residentId, exp: Math.floor(Date.now() / 1000) + 3600 })}.test`,
    refresh_token: 'test',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user,
  }
}

const savedSubscriptions = []
let unreadNotifications = []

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
  if (buildResult.status !== 0) throw new Error('Build failed for push E2E test')

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_BROWSER_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_BROWSER_EXECUTABLE }
      : {}),
  })

  const context = await browser.newContext({
    viewport: { width: 375, height: 667 },
    permissions: ['notifications'],
  })

  await context.addInitScript((storedSession) => {
    if (!localStorage.getItem('sb-stub-auth-token')) {
      localStorage.setItem('sb-stub-auth-token', JSON.stringify(storedSession))
    }
    window.__pwCapturedPushAlerts = []
    if (typeof ServiceWorkerRegistration !== 'undefined') {
      const originalShow = ServiceWorkerRegistration.prototype.showNotification
      ServiceWorkerRegistration.prototype.showNotification = function (title, options) {
        window.__pwCapturedPushAlerts.push({ title, options })
        if (typeof originalShow === 'function') {
          return originalShow.call(this, title, options).catch(() => {})
        }
        return Promise.resolve()
      }
    }
  }, makeSession())

  await context.route('https://stub.supabase.co/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const one = (req.headers().accept || '').includes('application/vnd.pgrst.object+json')
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const json = (value, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(value) })

    if (url.pathname === '/auth/v1/user') {
      return json({ id: residentId, email: residentUser.email, aud: 'authenticated', user_metadata: { role: 'resident', full_name: residentUser.full_name } })
    }
    if (url.pathname === '/rest/v1/users') {
      if (req.method() === 'PATCH') {
        Object.assign(residentUser, req.postDataJSON())
      }
      return json(one ? residentUser : [residentUser])
    }
    if (url.pathname === '/rest/v1/push_subscriptions') {
      if (req.method() === 'POST' || req.method() === 'PATCH') {
        savedSubscriptions.push({ method: req.method(), body: req.postDataJSON() })
      }
      return json(savedSubscriptions.map((s) => s.body))
    }
    if (url.pathname === '/rest/v1/notifications') {
      if (req.headers().prefer?.includes('count=exact')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { ...cors, 'content-range': `0-${Math.max(0, unreadNotifications.length - 1)}/${unreadNotifications.length}` },
          body: JSON.stringify(unreadNotifications),
        })
      }
      return json(unreadNotifications)
    }
    return json([])
  })

  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto(`${base}/community/profile`)
  await page.getByRole('switch', { name: 'Phone push alerts', exact: true }).waitFor({ timeout: 20000 })
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 })

  // Verify bundled service worker includes our push handler script
  const swResponse = await page.evaluate(async () => (await fetch('/sw.js')).text())
  assert.ok(swResponse.includes('push-sw.js'), 'Service worker must import /push-sw.js handler')

  // Enable Phone push alerts and send test alert
  const toggle = page.getByRole('switch', { name: 'Phone push alerts', exact: true })
  assert.equal(await toggle.getAttribute('aria-checked'), 'false', 'Phone push switch starts off before enabling')
  await toggle.click()
  await page.getByRole('button', { name: 'Send test phone alert', exact: true }).waitFor({ timeout: 10000 })
  assert.equal(await toggle.getAttribute('aria-checked'), 'true', 'Phone push switch turns on after enabling')
  assert.equal(
    savedSubscriptions.some((s) => s.method === 'POST' && s.body?.is_active === true),
    true,
    'Active device push subscription should persist to Supabase',
  )

  await page.getByRole('button', { name: 'Send test phone alert', exact: true }).click()
  await page.waitForFunction(() => window.__pwCapturedPushAlerts.length >= 1, null, { timeout: 10000 })
  const testAlert = await page.evaluate(() => window.__pwCapturedPushAlerts[0])
  assert.equal(testAlert.title, 'PowerWatch Phone Alerts Active')

  // Simulate an incoming dispatch notification arriving while user tabs back in -> triggers phone notification!
  unreadNotifications = [
    {
      id: 'notif-live-1',
      type: 'report_status',
      title: 'Response crew is nearby',
      body: 'Field crew is within 250 m of PW-2026-0050 in Brgy. Guinoyuran.',
      report_reference: 'PW-2026-0050',
      read_at: null,
      created_at: new Date().toISOString(),
    },
  ]
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.waitForFunction(
    () => window.__pwCapturedPushAlerts.some((a) => a.title === 'Response crew is nearby'),
    null,
    { timeout: 10000 },
  )
  const nearbyAlert = await page.evaluate(() =>
    window.__pwCapturedPushAlerts.find((a) => a.title === 'Response crew is nearby'),
  )
  assert.equal(nearbyAlert.options.data.url, '/community/reports/PW-2026-0050')

  assert.deepEqual(errors, [])
  await context.close()
  console.log('Push alerts E2E passed: SW push handler active, device subscribed, test alert shown, and incoming crew-nearby alert pushed cleanly.')
} finally {
  await browser?.close()
  if (server.listening) await new Promise((resolve) => server.close(resolve))
  const target = await realpath(tempDir)
  const rel = path.relative(tempRoot, target)
  if (!rel.startsWith('powerwatch-push-') || rel.includes(path.sep)) throw new Error('Unexpected temp directory')
  await rm(target, { recursive: true, force: true })
}
