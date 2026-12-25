import test from 'node:test'
import assert from 'node:assert/strict'
import { candidateGroups, sameIncident, manilaTime } from '../src/lib/incidents.js'
import { deliverAlerts, isPushEndpoint } from '../../backend/api/src/alertWorker.js'

test('incident matching stays within one root, time window, barangay, category and dataset', () => {
  const root = {
    id: 'main', rawStatus: 'verified', createdAt: '2026-12-25T00:00:00Z', isDemo: false,
    barangay: 'Poblacion', outageTypeId: 'line-fault', coordinates: { latitude: 7.9, longitude: 125.1 },
  }
  const near = { ...root, rawStatus: 'pending', id: 'near', coordinates: { latitude: 7.902, longitude: 125.1 } }
  const far = { ...near, id: 'far', coordinates: { latitude: 7.904, longitude: 125.1 } }
  assert.equal(sameIncident(near, far), true)
  assert.deepEqual(candidateGroups([near, far, root]), [[root, near]])
  assert.equal(sameIncident(root, { ...near, coordinates: null }), true)
  for (const change of [{ isDemo: true }, { assignedStaffId: 'already dispatched' }, { barangay: 'Other' },
    { outageTypeId: 'other' }, { createdAt: '2026-12-25T03:00:01Z' }, { masterReference: 'linked' }]) {
    assert.equal(sameIncident(root, { ...near, ...change }), false)
  }
  assert.equal(manilaTime(root.createdAt), '2026-12-25T08:00')
})

test('worker sends only to the active recipient through a supported HTTPS push service and acknowledges its lease', async () => {
  const endpoint = 'https://fcm.googleapis.com/example'
  assert.equal(isPushEndpoint(endpoint), true)
  assert.equal(isPushEndpoint('https://example.test/'), false)
  assert.equal(isPushEndpoint('http://fcm.googleapis.com/example'), false)
  const row = { recipient_user_id: 'owner', notification_id: 'n', id: 'd', leased_until: 'lease', event_type: 'schedule' }
  const filters = []
  let changes
  const client = {
    rpc: async name => {
      assert.equal(name, 'claim_powerwatch_push')
      return { data: [row] }
    },
    from: table => ({
      select() { return this },
      update(data) { changes = data; return this },
      eq(field, value) { filters.push([table, field, value]); return this },
      data: [{ endpoint }, { endpoint: 'https://example.test/' }],
    }),
  }
  await deliverAlerts(client, async (devices, message, recipients) => {
    assert.deepEqual(recipients.recipientUserIds,['owner'])
    assert.deepEqual(devices, [{ endpoint }])
    assert.equal(message.url, '/community/schedule')
    assert.equal(message.tag, 'pw-notif-n')
    return { status: 'sent', providerMessage: 'OK' }
  })
  assert.deepEqual(changes, { status: 'sent', provider_message: 'OK', leased_until: null })
  assert.deepEqual(filters, [
    ['push_subscriptions', 'user_id', 'owner'], ['push_subscriptions', 'is_active', true],
    ['push_subscriptions', 'mode', 'webpush'], ['alert_deliveries', 'id', 'd'],
    ['alert_deliveries', 'leased_until', 'lease'],
  ])
})

test('leased SMS and email entries use their own relay without sending push again', async () => {
  const sent = []
  const rows = ['sms','email'].map(channel => ({ id:channel, managed_relay:true, channel }))
  const client = {
    rpc: async () => ({ data:rows }),
    from: name => ({
      update(data) { assert.equal(name,'alert_deliveries'); assert.equal(data.status,'sent'); return this },
      eq() { return this },
    }),
  }
  await deliverAlerts(client, () => assert.fail('wrong channel'), false, async row => {
    sent.push(row.channel)
    return { status:'sent', providerMessage:'OK' }
  })
  assert.deepEqual(sent.sort(),['email','sms'])
})
