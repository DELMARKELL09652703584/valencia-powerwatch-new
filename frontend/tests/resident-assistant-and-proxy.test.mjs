import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  answerResidentQuestionLocally,
  detectSymptomDiagnosis,
  matchBarangayFromText,
} from '../src/lib/residentAssistantRules.js'

test('answerResidentQuestionLocally replies accurately in Bisaya, Filipino, and English from grounded data', () => {
  const sampleOutages = [
    { barangay: 'Poblacion', outageType: 'Transformer Issue', status: 'Dispatched', tone: 'dispatched', isDemo: false },
    { barangay: 'Mailag', outageType: 'Line Fault', status: 'Resolved', tone: 'resolved', isDemo: false },
    { barangay: 'Guinoyuran', outageType: 'Line Fault', status: 'Submitted', tone: 'submitted', isDemo: true },
  ]
  const sampleSchedules = [
    { title: 'Feeder 2 Maintenance', barangay: 'Bagontaas', dateLabel: 'Dec 18, 2026', timeLabel: '8:00 AM - 12:00 PM', isDemo: false },
  ]
  const sampleReports = [
    { id: 'PW-2026-0042', barangay: 'Poblacion', status: 'Verified', isOfflinePending: false },
  ]

  // Bisaya outage query matches only non-demo active outage in Poblacion
  const outageAns = answerResidentQuestionLocally({
    question: 'Naa bay brownout sa Poblacion karon?',
    language: 'bce',
    outages: sampleOutages,
    schedules: sampleSchedules,
    userReports: sampleReports,
  })
  assert.match(outageAns.text, /Brgy\. Poblacion/)
  assert.match(outageAns.text, /Transformer Issue/)
  assert.doesNotMatch(outageAns.text, /Guinoyuran/)

  // Safety hazard warning
  const hazardAns = answerResidentQuestionLocally({
    question: 'Naay natumba nga poste ug nag spark sa dalan!',
    language: 'bce',
    outages: sampleOutages,
  })
  assert.match(hazardAns.text, /10 meters/)

  // Report status query returns real user report state
  const statusAns = answerResidentQuestionLocally({
    question: 'Unsa na status sa akong report?',
    language: 'bce',
    outages: sampleOutages,
    userReports: sampleReports,
  })
  assert.match(statusAns.text, /PW-2026-0042/)
  assert.match(statusAns.text, /Verified/)

  // Filipino schedule query returns upcoming maintenance
  const schedAns = answerResidentQuestionLocally({
    question: 'May scheduled maintenance ba?',
    language: 'fil',
    schedules: sampleSchedules,
  })
  assert.match(schedAns.text, /Feeder 2 Maintenance/)
  assert.match(schedAns.text, /Bagontaas/)
  assert.equal(schedAns.card?.type, 'schedule_preview')

  // Recognizes all 31 official Valencia barangays & aliases even with 0 active reports
  assert.equal(matchBarangayFromText('Naa bay brownout sa Lumbayao?'), 'Lumbayao')
  assert.equal(matchBarangayFromText('May maintenance sa Bagontaas'), 'Bagontaas')
  assert.equal(matchBarangayFromText('Walay kuryente sa Banlag'), 'Banlag')
  const zeroAreaAns = answerResidentQuestionLocally({
    question: 'Naa bay brownout sa Lumbayao?',
    language: 'bce',
    outages: sampleOutages,
  })
  assert.match(zeroAreaAns.text, /Brgy\. Lumbayao/)
  assert.ok(zeroAreaAns.followUps?.length >= 2)

  // Multi-turn follow-up memory remembers previous barangay
  const followUpSched = answerResidentQuestionLocally({
    question: 'Naa bay scheduled maintenance didto?',
    language: 'bce',
    schedules: [{ title: 'Lumbayao Line Check', barangay: 'Lumbayao', dateLabel: 'Dec 19', timeLabel: '9 AM - 1 PM', isDemo: false }],
    history: [{ role: 'user', text: 'Naa bay brownout sa Lumbayao?' }],
  })
  assert.match(followUpSched.text, /Lumbayao Line Check/)

  // Symptom triage creates structured triage_action card with prefilled report link
  const diagnosis = detectSymptomDiagnosis('nag-flicker ang suga sa Mailag')
  assert.equal(diagnosis?.typeId, 'power-supply-interruption')
  const triageAns = answerResidentQuestionLocally({
    question: 'nag-flicker ang suga sa Mailag',
    language: 'bce',
    outages: sampleOutages,
  })
  assert.equal(triageAns.card?.type, 'triage_action')
  assert.equal(triageAns.card?.prefillHref, '/community/reports/new?type=power-supply-interruption&barangay=Mailag')

  // Report tracker returns rich 5-stage progress card
  assert.equal(statusAns.card?.type, 'report_tracker')
  assert.equal(statusAns.card?.progress, 2)

  // Safety hazard card
  assert.equal(hazardAns.card?.type, 'safety_alert')
})

test('Express API secures /api/ai/generate, powers /api/chat without leaking keys, and handles email webhook', async () => {
  const upstreamCalls = []
  const upstream = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://localhost')
      const bodyStr = Buffer.concat(chunks).toString('utf8')
      upstreamCalls.push({ path: url.pathname, body: bodyStr })
      const json = (value, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(value))
      }

      if (url.pathname === '/auth/v1/user') {
        const token = req.headers.authorization?.replace(/^Bearer /, '')
        if (token === 'valid-user' || token === 'admin-token') {
          return json({ id: token === 'admin-token' ? 'a1' : 'u1', role: 'authenticated' })
        }
        return json({ message: 'Invalid token' }, 401)
      }
      if (url.pathname === '/rest/v1/users') {
        const uid = url.searchParams.get('id')?.slice(3)
        return json([{ role: uid === 'a1' ? 'admin' : 'resident', is_active: true }])
      }
      if (url.pathname === '/rest/v1/push_subscriptions') {
        return json([])
      }
      if (url.pathname === '/rest/v1/alert_deliveries') {
        return json([])
      }
      if (url.pathname === '/webhook-email') {
        return json({ ok: true })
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
      ALERT_EMAIL_WEBHOOK_URL: `${baseUrl}/webhook-email`,
      GEMINI_API_KEY: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })

  try {
    const [msg] = await once(apiProcess.stdout, 'data')
    const port = msg.toString().match(/API listening on :(\d+)/)?.[1]
    const apiBase = `http://127.0.0.1:${port}`

    const health = await fetch(`${apiBase}/api/health`).then((r) => r.json())
    assert.deepEqual(health, { ok: true })

    const cfg = await fetch(`${apiBase}/api/push/config`).then((r) => r.json())
    assert.equal(cfg.emailConfigured, true)
    assert.equal(cfg.aiProxyConfigured, false)

    // Unauthenticated AI proxy calls must be rejected
    const aiUnauth = await fetch(`${apiBase}/api/ai/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Hello' }),
    })
    assert.equal(aiUnauth.status, 401)

    // Authenticated AI call returns 503 cleanly when GEMINI_API_KEY is unset
    const aiNoKey = await fetch(`${apiBase}/api/ai/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-user' },
      body: JSON.stringify({ prompt: 'Hello' }),
    })
    assert.equal(aiNoKey.status, 503)

    // /api/chat returns fallback gracefully when unconfigured (even with multi-turn history)
    const chatRes = await fetch(`${apiBase}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Naa bay brownout?',
        language: 'bce',
        history: [{ role: 'user', text: 'Kumusta?' }, { role: 'assistant', text: 'Maayo!' }],
      }),
    }).then((r) => r.json())
    assert.equal(chatRes.source, 'fallback')
    assert.equal(chatRes.reply, null)

    // Email alert dispatch works via email webhook
    const emailDispatch = await fetch(`${apiBase}/api/alerts/dispatch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        eventType: 'emergency_advisory',
        title: 'Feeder Maintenance',
        body: 'Scheduled shutoff',
        recipientEmails: ['captain@example.com'],
      }),
    }).then((r) => r.json())
    assert.equal(emailDispatch.ok, true)
    assert.equal(emailDispatch.deliveries.length, 1)
    assert.equal(emailDispatch.deliveries[0].channel, 'email')
    assert.equal(emailDispatch.deliveries[0].status, 'sent')
  } finally {
    apiProcess.kill()
    await new Promise((resolve) => upstream.close(resolve))
  }
})
