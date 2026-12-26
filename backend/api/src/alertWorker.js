/**
 * Validates that a user-supplied browser Web Push subscription endpoint points
 * only to recognized push service providers over HTTPS without custom ports/auth.
 */
export function isPushEndpoint(endpoint) {
  try {
    const url = new URL(endpoint)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
    return ['fcm.googleapis.com', 'android.googleapis.com', 'web.push.apple.com',
      'updates.push.services.mozilla.com', 'push.services.mozilla.com'].includes(url.hostname) ||
      url.hostname.endsWith('.notify.windows.com') || url.hostname.endsWith('.push.apple.com')
  } catch {
    return false
  }
}

/**
 * Claims queued rows with a DB lease via `claim_powerwatch_push` so concurrent
 * Render API instances never duplicate push/SMS/email alerts, then dispatches
 * batches of up to 5 notifications in parallel.
 */
export async function deliverAlerts(client, sendBatch, useRelay = false, sendRelay) {
  const { data: notices, error } = await client.rpc('claim_powerwatch_push')
  if (error) throw error
  async function push(row) {
    const { data: devices, error: lookupError } = await client.from('push_subscriptions')
      .select('endpoint,p256dh,auth').eq('user_id', row.recipient_user_id).eq('is_active', true).eq('mode', 'webpush')
    if (lookupError) throw lookupError
    const ref = encodeURIComponent(row.report_reference || '')
    const url = row.event_type === 'assignment' ? '/staff/jobs'
      : row.event_type === 'announcement' ? '/community/announcements'
        : row.event_type === 'schedule' ? '/community/schedule'
          : ref ? '/community/reports/' + ref : '/community/notifications'
    const active = (devices || []).filter(device => useRelay || isPushEndpoint(device.endpoint))
    return active.length
      ? await sendBatch(active, {
          title: row.title, body: row.body || '', url,
          priority: ['assignment', 'announcement'].includes(row.event_type) ? 'high' : 'normal',
          tag: 'pw-notif-' + row.notification_id,
        }, { recipientUserIds: [row.recipient_user_id], eventType: row.event_type, reportReference: row.report_reference })
      : { status: 'skipped', providerMessage: 'No active devices' }
  }
  async function deliver(row) {
    const result = row.managed_relay ? await sendRelay(row) : await push(row)
    const saved = await client.from('alert_deliveries').update({
      status: result.status, provider_message: result.providerMessage, leased_until: null,
    }).eq('id', row.id).eq('leased_until', row.leased_until)
    if (saved.error) throw saved.error
  }
  // Keep batches within the lease even when several providers time out.
  for (let i = 0; i < (notices?.length || 0); i += 5) {
    await Promise.all(notices.slice(i, i + 5).map(deliver))
  }
  return notices?.length || 0
}

export function startAlertWorker(client, sendBatch, useRelay = false, sendRelay) {
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      // Drain large area broadcasts without a 15-second pause between full batches.
      for (let i = 0; i < 40; i++) {
        if (await deliverAlerts(client, sendBatch, useRelay, sendRelay) < 25) break
      }
    } catch {
      console.warn('[PowerWatch] Alert worker failed. Check the database migrations and service configuration.')
    } finally { running = false }
  }
  tick()
  setInterval(tick, 15000).unref()
  return tick
}
