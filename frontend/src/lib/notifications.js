import { supabase } from './supabase'
import { loadAnnouncements } from './announcements'
import {
  getOfflineQueueState,
  getOutboxItems,
  isOfflineNetworkError,
  isOnlineStatus,
  readCachedPortalItems,
  writeCachedPortalItems,
} from './offlineQueue'
import { getResilientUserId } from './offlineSession'
import { dispatchExternalAlertNotice } from './pushAlerts'

// When the resident last opened the notifications page — new advisories
// published after this count as unread.
export const LAST_SEEN_KEY = 'pw:lastSeenAnnouncements'
export const NOTIFICATIONS_UPDATED_EVENT = 'pw:notifications-updated'

export const defaultNotificationPreferences = {
  outageAlerts: true,
  reportStatusUpdates: true,
  scheduledReminders: false,
}

function emitNotificationsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT))
  }
}

async function currentUserId() {
  if (!supabase) return null
  return getResilientUserId(supabase)
}

function toNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body ?? '',
    reportReference: row.report_reference ?? null,
    readAt: row.read_at ?? null,
    createdAt: row.created_at,
  }
}

export async function loadNotifications(limit = 50) {
  if (!supabase) return []
  const userId = await currentUserId()
  if (!userId) return []

  const cacheKey = `resident_notifications:${userId}`
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return cached ?? []
  }

  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, type, title, body, report_reference, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) throw error
    const mapped = (data ?? []).map(toNotification)
    await writeCachedPortalItems(cacheKey, mapped)
    return mapped
  } catch (error) {
    if (isOfflineNetworkError(error)) {
      const cached = await readCachedPortalItems(cacheKey)
      return cached ?? []
    }
    throw error
  }
}

export async function markAllNotificationsRead(minAnnouncementTimestamp = 0) {
  markAnnouncementsSeen(minAnnouncementTimestamp)

  if (!supabase) return
  const userId = await currentUserId()
  if (!userId) return

  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null)

  if (error) throw error
  emitNotificationsUpdated()
}

export async function markNotificationRead(id) {
  if (!supabase || !id) return
  const userId = await currentUserId()
  if (!userId) return

  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .is('read_at', null)

  if (error) throw error
  emitNotificationsUpdated()
}

export function getLastSeenAnnouncements() {
  const value = Number(localStorage.getItem(LAST_SEEN_KEY))
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function markAnnouncementsSeen(minTimestamp = 0) {
  try {
    const previous = getLastSeenAnnouncements()
    const next = Math.max(Date.now(), Number(minTimestamp) || 0, previous)
    localStorage.setItem(LAST_SEEN_KEY, String(next))
    emitNotificationsUpdated()
  } catch {
    // Private mode: the badge simply stays until localStorage works again.
  }
}

export async function countUnreadNotifications() {
  let count = 0
  const preferences = await loadNotificationPreferences().catch(() => defaultNotificationPreferences)

  if (supabase) {
    const userId = await currentUserId()
    if (userId) {
      const queuedItems = await getOutboxItems(userId).catch(() => getOfflineQueueState().items ?? [])
      count += queuedItems.filter((item) => item.kind === 'resident_report').length
      if (isOnlineStatus()) {
        try {
          const { count: stored } = await supabase
            .from('notifications')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .is('read_at', null)
          count += stored ?? 0
        } catch {
          const cached = await readCachedPortalItems(`resident_notifications:${userId}`)
          count += (cached ?? []).filter((row) => !row.readAt).length
        }
      } else {
        const cached = await readCachedPortalItems(`resident_notifications:${userId}`)
        count += (cached ?? []).filter((row) => !row.readAt).length
      }
    }
  } else {
    const queue = getOfflineQueueState()
    count += (queue.items ?? []).filter((item) => item.kind === 'resident_report').length
  }

  if (preferences.outageAlerts !== false) {
    const lastSeen = getLastSeenAnnouncements()
    const announcements = await loadAnnouncements(50).catch(() => [])
    if (lastSeen > 0) {
      count += announcements.filter(
        (row) => new Date(row.publishedAt).getTime() > lastSeen,
      ).length
    } else {
      // If not marked seen yet, count recent announcements from the last 14 days (up to 5)
      const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000
      const recent = announcements.filter(
        (row) => new Date(row.publishedAt).getTime() > fourteenDaysAgo,
      )
      count += Math.min(recent.length, 5)
    }
  }

  return count
}

export async function loadNotificationPreferences() {
  if (!supabase) return defaultNotificationPreferences
  const userId = await currentUserId()
  if (!userId) return defaultNotificationPreferences

  const cacheKey = `notification_preferences:${userId}`
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return cached?.[0] ?? defaultNotificationPreferences
  }

  try {
    const { data, error } = await supabase
      .from('users')
      .select('notification_preferences')
      .eq('id', userId)
      .maybeSingle()

    if (error) throw error
    const saved = data?.notification_preferences ?? {}
    const merged = { ...defaultNotificationPreferences, ...saved }
    await writeCachedPortalItems(cacheKey, [merged])
    return merged
  } catch {
    const cached = await readCachedPortalItems(cacheKey)
    return cached?.[0] ?? defaultNotificationPreferences
  }
}

export async function saveNotificationPreferences(preferences) {
  if (!supabase) return
  const userId = await currentUserId()
  if (!userId) return

  const { error } = await supabase
    .from('users')
    .update({ notification_preferences: preferences })
    .eq('id', userId)

  if (error) throw error
}

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function toAdminNotification(row, usersById = {}) {
  const user = usersById[row.user_id]
  return {
    ...toNotification(row),
    userId: row.user_id,
    recipientName: user?.fullName || user?.email || row.user_id,
    recipientRole: user?.role || '',
  }
}

// Admin: every delivery record, newest first.
export async function loadAdminNotifications(limit = 200) {
  const client = requireClient()
  const { data, error } = await client
    .from('notifications')
    .select('id, user_id, type, title, body, report_reference, read_at, created_at')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw error

  const userIds = [...new Set((data ?? []).map((row) => row.user_id).filter(Boolean))]
  const usersById = {}
  if (userIds.length > 0) {
    const { data: users } = await client
      .from('users')
      .select('id, email, full_name, role')
      .in('id', userIds)
    users?.forEach((user) => {
      usersById[user.id] = {
        fullName: user.full_name || '',
        email: user.email || '',
        role: user.role || '',
      }
    })
  }

  return (data ?? []).map((row) => toAdminNotification(row, usersById))
}

export async function loadNotificationRecipients() {
  const client = requireClient()
  const { data, error } = await client
    .from('users')
    .select('id, email, full_name, role, is_active')
    .order('full_name', { ascending: true })

  if (error) throw error
  return (data ?? []).map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.full_name || row.email?.split('@')[0] || '',
    role: row.role || '',
    isActive: row.is_active !== false,
  }))
}

export async function createAdminNotification({ recipientIds, title, body }) {
  const client = requireClient()
  const cleanTitle = (title || '').trim()
  const cleanBody = (body || '').trim()
  if (!cleanTitle || !cleanBody) throw new Error('Enter a title and message.')
  if (!recipientIds?.length) throw new Error('Select at least one recipient.')

  const payload = [...new Set(recipientIds)].map((user_id) => ({
    user_id,
    type: 'manual',
    title: cleanTitle,
    body: cleanBody,
  }))

  const { data, error } = await client
    .from('notifications')
    .insert(payload)
    .select('id, user_id, type, title, body, report_reference, read_at, created_at')

  if (error) throw error
  dispatchExternalAlertNotice({
    eventType: 'manual',
    title: cleanTitle,
    body: cleanBody,
    recipientUserIds: [...new Set(recipientIds)],
  })
  return data?.length ?? 0
}

export async function markAdminNotificationRead(id) {
  const client = requireClient()
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
}

export async function deleteAdminNotification(id) {
  const client = requireClient()
  const { error } = await client.from('notifications').delete().eq('id', id)
  if (error) throw error
}

export async function loadAlertDeliveries(limit = 200) {
  const client = requireClient()
  const { data, error } = await client
    .from('alert_deliveries')
    .select(
      'id, event_type, channel, recipient_label, recipient_contact, barangay, report_reference, title, body, status, provider_message, created_at',
    )
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return { rows: [], migrationMissing: true }
    }
    throw error
  }

  return {
    migrationMissing: false,
    rows: (data ?? []).map((row) => ({
      id: row.id,
      eventType: row.event_type || 'manual',
      channel: row.channel || 'pwa_push',
      recipientLabel: row.recipient_label || 'Recipient',
      recipientContact: row.recipient_contact || '',
      barangay: row.barangay || '',
      reportReference: row.report_reference || '',
      title: row.title || '',
      body: row.body || '',
      status: row.status || 'queued',
      providerMessage: row.provider_message || '',
      createdAt: row.created_at,
    })),
  }
}

export async function loadExternalDeliveryStatus() {
  const apiUrl = import.meta.env?.VITE_POWERWATCH_API_URL?.trim().replace(/\/+$/, '') || ''
  if (!apiUrl) {
    return {
      configured: false,
      reachable: false,
      pushConfigured: false,
      nativePushReady: false,
      smsConfigured: false,
      emailConfigured: false,
      aiProxyConfigured: false,
    }
  }

  try {
    const response = await fetch(`${apiUrl}/api/push/config`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(3500),
    })
    if (!response.ok) {
      return { configured: true, reachable: false }
    }
    const data = await response.json()
    return {
      configured: true,
      reachable: true,
      pushConfigured: Boolean(data?.pushConfigured),
      nativePushReady: Boolean(data?.nativePushReady),
      smsConfigured: Boolean(data?.smsConfigured),
      emailConfigured: Boolean(data?.emailConfigured),
      aiProxyConfigured: Boolean(data?.aiProxyConfigured),
    }
  } catch {
    return { configured: true, reachable: false }
  }
}
