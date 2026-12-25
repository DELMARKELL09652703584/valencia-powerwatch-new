import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

test('Express lets staff wake the queue without choosing the recipient, content or channel', async () => {
  const sent = new Map()
  const receipts = []
  const queued = []
  let started = false
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const payload = JSON.parse(Buffer.concat(chunks).toString() || '{}')
    const url = new URL(req.url, 'http://localhost')
    const json = value => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(value))
    }
    if (url.pathname === '/auth/v1/user') return json({ id: 'staff' })
    if (url.pathname === '/rest/v1/users') return json([{ role: 'staff', is_active: true }])
    if (url.pathname === '/rest/v1/rpc/claim_powerwatch_push') {
      started = true
      return json(queued.splice(0))
    }
    if (url.pathname === '/rest/v1/push_subscriptions') {
      return json([{ endpoint: 'https://push.example/1', p256dh: 'k', auth: 'a' }])
    }
    if (url.pathname === '/rest/v1/alert_deliveries') {
      receipts.push(payload.status)
      return json([])
    }
    if (url.pathname.startsWith('/mock/')) sent.set(url.pathname, payload)
    return json({})
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const api = spawn(process.execPath, ['src/index.js'], {
    cwd: fileURLToPath(new URL('../../backend/api/', import.meta.url)),
    env: {
      ...process.env, PORT:'0', SUPABASE_URL:base, SUPABASE_PUBLISHABLE_KEY:'test-only',
      POWERWATCH_ALERT_WORKER:'true', SUPABASE_SERVICE_ROLE_KEY:'mock-only',
      WEB_PUSH_WEBHOOK_URL:base+'/mock/push', ALERT_SMS_WEBHOOK_URL:base+'/mock/sms',
      ALERT_EMAIL_WEBHOOK_URL:base+'/mock/email',
    },
    stdio:['ignore','pipe','inherit'],
  })
  async function waitFor(predicate) {
    for (let i=0; i<200; i++) {
      if (predicate()) return
      await delay(50)
    }
    assert.fail('Local alert worker did not finish')
  }
  try {
    let stdout = ''
    api.stdout.on('data', chunk => { stdout += chunk })
    await waitFor(() => started && /API listening on :\d+/.test(stdout))
    const port = stdout.match(/API listening on :(\d+)/)[1]
    const dispatch = eventType => fetch('http://127.0.0.1:' + port + '/api/alerts/dispatch', {
      method:'POST', headers:{Authorization:'Bearer stub','Content-Type':'application/json'},
      body:JSON.stringify({eventType, title:'Override', recipientUserIds:['different']}),
    })
    assert.equal((await dispatch('manual')).status,403)
    const notice = { title:'From database', body:'Area update', leased_until:'lease', recipient_user_id:'actual' }
    queued.push(
      {...notice, id:'p', channel:'pwa_push', event_type:'report_status', report_reference:'PW-001', notification_id:'n'},
      {...notice, id:'s', channel:'sms', managed_relay:true, recipient_contact:'mock-number'},
      {...notice, id:'e', channel:'email', managed_relay:true, recipient_contact:'owner@example.test'},
    )
    assert.equal((await dispatch('process_queue')).status,202)
    await waitFor(() => receipts.length===3)
    assert.deepEqual(receipts,['sent','sent','sent'])
    assert.equal(sent.get('/mock/push').title,'From database')
    assert.deepEqual(sent.get('/mock/push').recipientUserIds,['actual'])
    assert.equal(sent.get('/mock/push').url,'/community/reports/PW-001')
    assert.equal(sent.get('/mock/sms').to,'mock-number')
    assert.deepEqual(sent.get('/mock/email').to,['owner@example.test'])
  } finally {
    api.kill()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
})
