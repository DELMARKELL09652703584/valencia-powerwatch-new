import { supabase } from './supabase.js'

const NOTIFICATIONS_UPDATED_EVENT = 'pw:notifications-updated'
const DEVICE_ID_KEY = 'pw:push-device-id'
const SEEN_ALERT_IDS_PREFIX = 'pw:seen-push-ids:'
const PHONE_ALERTS_PREF_PREFIX = 'pw:phone-alerts:'
const apiUrl = import.meta.env?.VITE_POWERWATCH_API_URL?.trim().replace(/\/+$/, '')

export function isPushNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator
}

export function getNotificationPermissionState() {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

function getOrCreateDeviceId() {
  try {
    let existing = localStorage.getItem(DEVICE_ID_KEY)
    if (!existing) {
      existing =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      localStorage.setItem(DEVICE_ID_KEY, existing)
    }
    return existing
  } catch {
    return 'local-device'
  }
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

async function resolveVapidPublicKey() {
  const envKey = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY?.trim()
  if (envKey) return envKey
  if (!apiUrl) return ''

  try {
    const response = await fetch(`${apiUrl}/api/push/config`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) return ''
    const data = await response.json()
    return typeof data?.publicKey === 'string' ? data.publicKey.trim() : ''
  } catch {
    return ''
  }
}

export function resolveNotificationTargetUrl(row, role = 'resident') {
  if (role === 'staff') {
    if (row?.type === 'assignment' && row?.reportReference) {
      return `/staff/map?job=${encodeURIComponent(row.reportReference)}`
    }
    if (row?.type === 'assignment') return '/staff/jobs'
    return '/staff/notifications'
  }

  if (row?.reportReference || row?.report_reference) {
    const ref = row.reportReference || row.report_reference
    return `/community/reports/${encodeURIComponent(ref)}`
  }
  if (row?.type === 'announcement') return '/community/announcements'
  if (row?.type === 'schedule') return '/community/schedule'
  return '/community/notifications'
}

export async function showDevicePushNotification({
  title,
  body,
  url = '/community/notifications',
  tag = `pw-alert-${Date.now()}`,
  priority = 'normal',
} = {}) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false

  const options = {
    body: body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag,
    renotify: true,
    requireInteraction: priority === 'high',
    data: { url },
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg?.showNotification) {
        await reg.showNotification(title || 'Valencia PowerWatch', options)
        return true
      }
    }
    new Notification(title || 'Valencia PowerWatch', options)
    return true
  } catch {
    return false
  }
}

export async function getDevicePushState(userId = null, client = supabase) {
  const supported = isPushNotificationSupported()
  const permission = getNotificationPermissionState()
  if (!supported || permission !== 'granted') {
    return { supported, permission, enabled: false, mode: 'off', endpoint: '' }
  }

  let resolvedUserId = userId
  if (!resolvedUserId && client?.auth?.getUser) {
    try {
      const { data } = await client.auth.getUser()
      resolvedUserId = data?.user?.id ?? null
    } catch {
      // Ignore auth lookup errors
    }
  }

  let localPref = null
  try {
    if (resolvedUserId) {
      localPref = localStorage.getItem(`${PHONE_ALERTS_PREF_PREFIX}${resolvedUserId}`)
    }
  } catch {
    // Ignore private mode restrictions
  }

  if (localPref === 'disabled') {
    return { supported, permission, enabled: false, mode: 'off', endpoint: '' }
  }

  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager?.getSubscription?.()
    if (sub?.endpoint) {
      return {
        supported,
        permission,
        enabled: true,
        mode: 'webpush',
        endpoint: sub.endpoint,
      }
    }
  } catch {
    // Fallback to local PWA alert mode
  }

  const enabledLocal = localPref === 'enabled'
  return {
    supported,
    permission,
    enabled: enabledLocal,
    mode: enabledLocal ? 'local_pwa' : 'off',
    endpoint: enabledLocal ? `pw-local-pwa:${getOrCreateDeviceId()}` : '',
  }
}

async function savePushPreferenceOnUser(userId, enabled) {
  if (!supabase || !userId) return
  try {
    const { data } = await supabase
      .from('users')
      .select('notification_preferences')
      .eq('id', userId)
      .maybeSingle()

    const current = data?.notification_preferences ?? {}
    await supabase
      .from('users')
      .update({
        notification_preferences: {
          ...current,
          devicePushEnabled: Boolean(enabled),
        },
      })
      .eq('id', userId)
  } catch {
    // Preference sync failure should not break permission grant
  }
}

export async function enablePhonePushAlerts({ userId, client = supabase } = {}) {
  if (!isPushNotificationSupported()) {
    return {
      ok: false,
      permission: 'unsupported',
      reason: 'Browser notifications are not supported on this device.',
    }
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()

  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      reason:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings. Allow notifications for PowerWatch to get phone alerts.'
          : 'Notification permission was dismissed.',
    }
  }

  let endpoint = `pw-local-pwa:${getOrCreateDeviceId()}`
  let p256dh = ''
  let auth = ''
  let mode = 'local_pwa'

  try {
    const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.ready)
    const vapidPublicKey = await resolveVapidPublicKey()
    if (reg?.pushManager && vapidPublicKey) {
      let sub = await reg.pushManager.getSubscription()
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        })
      }
      const serialized = sub.toJSON?.() ?? {}
      if (sub.endpoint) {
        endpoint = sub.endpoint
        p256dh = serialized.keys?.p256dh ?? ''
        auth = serialized.keys?.auth ?? ''
        mode = 'webpush'
      }
    }
  } catch {
    // Gracefully stay in active PWA service worker notification mode
  }

  let resolvedUserId = userId
  if (!resolvedUserId && client?.auth?.getUser) {
    try {
      const { data } = await client.auth.getUser()
      resolvedUserId = data?.user?.id ?? null
    } catch {
      // Ignore auth lookup failure
    }
  }

  try {
    if (resolvedUserId) localStorage.setItem(`${PHONE_ALERTS_PREF_PREFIX}${resolvedUserId}`, 'enabled')
  } catch {
    // Ignore storage quota issues
  }

  if (client && resolvedUserId) {
    try {
      await client.from('push_subscriptions').upsert(
        {
          user_id: resolvedUserId,
          endpoint,
          p256dh,
          auth,
          mode,
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 240) : '',
          is_active: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      )
    } catch {
      // Optional migration may not be run yet
    }
    await savePushPreferenceOnUser(resolvedUserId, true)
  }

  return { ok: true, permission: 'granted', mode, endpoint }
}

export async function disablePhonePushAlerts({ userId, client = supabase } = {}) {
  let resolvedUserId = userId
  if (!resolvedUserId && client?.auth?.getUser) {
    try {
      const { data } = await client.auth.getUser()
      resolvedUserId = data?.user?.id ?? null
    } catch {
      // Ignore auth lookup failure
    }
  }

  try {
    if (resolvedUserId) localStorage.setItem(`${PHONE_ALERTS_PREF_PREFIX}${resolvedUserId}`, 'disabled')
  } catch {
    // Ignore private mode restrictions
  }

  let endpoint = `pw-local-pwa:${getOrCreateDeviceId()}`
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.()
    const sub = await reg?.pushManager?.getSubscription?.()
    if (sub) {
      endpoint = sub.endpoint || endpoint
      await sub.unsubscribe()
    }
  } catch {
    // Ignore unsubscribe errors
  }

  if (client && resolvedUserId) {
    try {
      await client
        .from('push_subscriptions')
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq('user_id', resolvedUserId)
        .eq('endpoint', endpoint)
    } catch {
      // Ignore if migration hasn't run yet
    }
    await savePushPreferenceOnUser(resolvedUserId, false)
  }

  return { ok: true, enabled: false }
}

export async function sendTestPhoneAlert({ role = 'resident' } = {}) {
  const url = role === 'staff' ? '/staff/jobs' : '/community/notifications'
  return showDevicePushNotification({
    title: role === 'staff' ? 'PowerWatch Dispatch Alert Active' : 'PowerWatch Phone Alerts Active',
    body:
      role === 'staff'
        ? 'You will receive alerts for new dispatches and job updates on this device.'
        : 'You will receive alerts when crews are dispatched, approaching nearby, or during outage advisories.',
    url,
    tag: `pw-test-${role}`,
  })
}

function getSeenAlertIds(userId) {
  try {
    const raw = localStorage.getItem(`${SEEN_ALERT_IDS_PREFIX}${userId}`)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function rememberAlertIds(userId, ids) {
  try {
    const trimmed = [...new Set(ids)].slice(-80)
    localStorage.setItem(`${SEEN_ALERT_IDS_PREFIX}${userId}`, JSON.stringify(trimmed))
  } catch {
    // Ignore private mode
  }
}

export function shouldDeliverNotificationRow(row, prefs = {}) {
  if (!row || row.read_at) return false
  if (prefs.devicePushEnabled === false) return false
  if (row.type === 'assignment') return prefs.staff?.newAssignments !== false
  if (row.type === 'announcement') return prefs.outageAlerts !== false
  if (row.type === 'schedule') return row.schedule_id ? true : Boolean(prefs.scheduledReminders)
  if (row.type === 'report_status') return prefs.reportStatusUpdates !== false
  return true
}

// Only request a flush. The API derives destinations and text from committed notifications.
export function wakeAlertQueue() {
  return dispatchExternalAlertNotice({ eventType: 'process_queue' })
}

export async function dispatchExternalAlertNotice({
  eventType,
  barangay = null,
  reportReference = null,
  title,
  body,
  recipientUserIds = [],
  client = supabase,
} = {}) {
  if (!apiUrl || !client || (!title && eventType !== 'process_queue')) return null
  try {
    const { data } = await client.auth.getSession()
    const token = data?.session?.access_token
    if (!token) return null

    const response = await fetch(`${apiUrl}/api/alerts/dispatch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        eventType,
        barangay,
        reportReference,
        title,
        body,
        recipientUserIds,
      }),
      signal: AbortSignal.timeout(4500),
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

export function startPhoneAlertWatcher(client = supabase) {
  if (typeof window === 'undefined' || !client?.auth) return () => {}

  let active = true
  let channel = null
  let currentUid = null
  let currentRole = 'resident'
  let currentPrefs = {}
  let pollTimer = null
  let initializedSeedForUid = null

  const emitRefresh = () => window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))

  const handleIncomingRow = async (row, { notifyUser = true } = {}) => {
    if (!row?.id || !currentUid) return
    const seen = getSeenAlertIds(currentUid)
    if (seen.includes(row.id)) return

    rememberAlertIds(currentUid, [...seen, row.id])
    emitRefresh()

    if (!notifyUser) return
    if (localStorage.getItem(`${PHONE_ALERTS_PREF_PREFIX}${currentUid}`) === 'disabled') return
    if (!shouldDeliverNotificationRow(row, currentPrefs)) return

    await showDevicePushNotification({
      title: row.title || 'PowerWatch Alert',
      body: row.body || '',
      url: resolveNotificationTargetUrl(row, currentRole),
      tag: `pw-notif-${row.id}`,
      priority: /emergency|dispatched|nearby/i.test(`${row.title} ${row.body}`) ? 'high' : 'normal',
    })
  }

  const checkUnreadAlerts = async () => {
    if (!active || !currentUid || navigator.onLine === false) return
    try {
      const { data } = await client
        .from('notifications')
        .select('*')
        .eq('user_id', currentUid)
        .is('read_at', null)
        .order('created_at', { ascending: false })
        .limit(10)

      if (!active || !Array.isArray(data)) return

      const isFirstSeed = initializedSeedForUid !== currentUid && getSeenAlertIds(currentUid).length === 0
      initializedSeedForUid = currentUid

      if (isFirstSeed) {
        rememberAlertIds(
          currentUid,
          data.map((row) => row.id),
        )
        return
      }

      for (const row of [...data].reverse()) {
        await handleIncomingRow(row, { notifyUser: true })
      }
    } catch {
      // Ignore transient network errors while watching alerts
    }
  }

  const attachUserWatcher = async (session) => {
    if (channel) {
      await client.removeChannel(channel).catch(() => {})
      channel = null
    }
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }

    const uid = session?.user?.id ?? null
    currentUid = uid
    if (!uid) return

    currentRole = session?.user?.user_metadata?.role || 'resident'
    try {
      const { data: userRow } = await client
        .from('users')
        .select('role, notification_preferences')
        .eq('id', uid)
        .maybeSingle()
      if (userRow?.role) currentRole = userRow.role
      if (userRow?.notification_preferences) currentPrefs = userRow.notification_preferences
    } catch {
      // Fallback to session metadata role
    }

    if (currentRole !== 'resident' && currentRole !== 'staff') return

    await checkUnreadAlerts()

    try {
      if (typeof client.channel === 'function') {
        channel = client
          .channel(`pw-alerts:${uid}`)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'notifications',
              filter: `user_id=eq.${uid}`,
            },
            (payload) => {
              if (payload?.new) handleIncomingRow(payload.new, { notifyUser: true })
            },
          )
          .subscribe()
      }
    } catch {
      // Polling fallback stays active below if Realtime is unavailable
    }

    pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') checkUnreadAlerts()
    }, 20000)
  }

  client.auth.getSession().then(({ data }) => {
    if (active) attachUserWatcher(data?.session ?? null)
  }).catch(() => {})

  const { data: authSub } = client.auth.onAuthStateChange((_event, session) => {
    if (active) attachUserWatcher(session ?? null)
  })

  const onVisible = () => {
    if (document.visibilityState === 'visible') checkUnreadAlerts()
  }
  const onOnline = () => checkUnreadAlerts()
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', onOnline)

  return () => {
    active = false
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('online', onOnline)
    if (pollTimer) clearInterval(pollTimer)
    if (channel) client.removeChannel(channel).catch(() => {})
    authSub?.subscription?.unsubscribe()
  }
}
