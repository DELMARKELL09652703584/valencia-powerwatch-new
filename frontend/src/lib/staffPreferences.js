import { supabase } from './supabase'
import { NOTIFICATIONS_UPDATED_EVENT } from './notifications'
import { isOfflineNetworkError, isOnlineStatus, readCachedPortalItems, writeCachedPortalItems } from './offlineQueue'
import { getResilientUserId } from './offlineSession'

export const staffPreferenceDefaults = {
  onDuty: true,
  shareLocation: false,
  newAssignments: true,
  dispatchUpdates: true,
}

export async function loadStaffAlertSettings() {
  if (!supabase) return { preferences: staffPreferenceDefaults, seenAssignmentsAt: 0 }
  const id = await getResilientUserId(supabase)
  if (!id) return { preferences: staffPreferenceDefaults, seenAssignmentsAt: 0 }

  let seenAssignmentsAt = 0
  try {
    seenAssignmentsAt = Number(localStorage.getItem(`pw:staff-assignments-seen:${id}`)) || 0
  } catch {
    seenAssignmentsAt = 0
  }

  const cacheKey = `staff_alert_settings:${id}`
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return {
      userId: id,
      preferences: { ...staffPreferenceDefaults, ...(cached?.[0] ?? {}) },
      seenAssignmentsAt,
    }
  }

  try {
    const { data, error } = await supabase
      .from('users')
      .select('notification_preferences')
      .eq('id', id)
      .single()
    if (error) throw error

    const prefs = { ...staffPreferenceDefaults, ...data?.notification_preferences?.staff }
    await writeCachedPortalItems(cacheKey, [prefs])
    return {
      userId: id,
      preferences: prefs,
      seenAssignmentsAt,
    }
  } catch (error) {
    if (isOfflineNetworkError(error)) {
      const cached = await readCachedPortalItems(cacheKey)
      return {
        userId: id,
        preferences: { ...staffPreferenceDefaults, ...(cached?.[0] ?? {}) },
        seenAssignmentsAt,
      }
    }
    throw error
  }
}

export function markStaffAssignmentsSeen(userId, timestamp) {
  if (!userId) return
  localStorage.setItem(`pw:staff-assignments-seen:${userId}`, String(timestamp))
  window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT))
}

export async function saveStaffPreference(userId, key, value) {
  const { data, error } = await supabase
    .from('users')
    .select('notification_preferences')
    .eq('id', userId)
    .single()
  if (error) throw error

  const preferences = data?.notification_preferences ?? {}
  const { error: saveError } = await supabase
    .from('users')
    .update({
      notification_preferences: {
        ...preferences,
        staff: { ...preferences.staff, [key]: value },
      },
    })
    .eq('id', userId)
  if (saveError) throw saveError
  window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT))
}
