import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const client = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temporaryRoot = await realpath(os.tmpdir())
const temporary = await mkdtemp(path.join(temporaryRoot, 'powerwatch-pwa-'))
const builds = [path.join(temporary, 'first'), path.join(temporary, 'second')]
let current = 0
let browser
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
const server = http.createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://localhost').pathname
    let file = path.resolve(builds[current], `.${pathname}`)
    if (!file.startsWith(`${builds[current]}${path.sep}`)) throw new Error('Invalid path')
    try {
      if (!(await stat(file)).isFile()) throw new Error('Not a file')
    } catch {
      file = path.join(builds[current], 'index.html')
    }
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})

try {
  for (const output of builds) {
    const result = spawnSync(process.execPath, [path.join(client, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', output], { cwd: client, stdio: 'inherit' })
    if (result.status !== 0) throw new Error('Production build failed')
  }
  const versions = await Promise.all(builds.map(async dir => JSON.parse(await readFile(path.join(dir, 'app-version.json'), 'utf8'))))
  assert.notEqual(versions[0].builtAt, versions[1].builtAt, 'Every build must have a different version')
  const workers = await Promise.all(builds.map(dir => readFile(path.join(dir, 'sw.js'), 'utf8')))
  assert.ok(workers.every(worker => worker.includes('app-version.json')), 'The build marker must be precached')
  assert.notEqual(workers[0], workers[1], 'Every build must produce a detectable service worker')

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_BROWSER_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_BROWSER_EXECUTABLE } : {}) })
  const context = await browser.newContext()
  const page = await context.newPage()
  const base = `http://127.0.0.1:${server.address().port}`
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(`${base}/login`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  await page.evaluate(() => { localStorage.setItem('pwa-test-record', 'preserved'); window.pwaTestMarker = 'original page' })
  const admin = await context.newPage()
  await admin.goto(`${base}/admin/login`)
  current = 1
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update())
  await page.getByText('App update available', { exact: true }).waitFor({ timeout: 30000 })
  await admin.getByText('App update available', { exact: true }).waitFor({ timeout: 30000 })
  assert.equal(await page.evaluate(() => window.pwaTestMarker), 'original page', 'The app must not reload before the user chooses to update')
  const load = page.waitForEvent('load', { timeout: 30000 })
  await page.getByRole('button', { name: 'Update app', exact: true }).click()
  await load
  await page.waitForFunction(async expected => (await (await fetch('/app-version.json')).json()).builtAt === expected, versions[1].builtAt)
  assert.equal(await page.evaluate(() => localStorage.getItem('pwa-test-record')), 'preserved', 'Updating must not clear local data')
  assert.equal(await page.getByText('App update available', { exact: true }).count(), 0)
  assert.deepEqual(errors, [])
  console.log('PWA update test passed: two builds, shared notification, user-approved update, and preserved local data.')
} finally {
  await browser?.close()
  if (server.listening) await new Promise(resolve => server.close(resolve))
  const target = await realpath(temporary)
  const relative = path.relative(temporaryRoot, target)
  if (!relative.startsWith('powerwatch-pwa-') || relative.includes(path.sep)) throw new Error('Unexpected temporary test directory')
  await rm(target, { recursive: true, force: true })
}
