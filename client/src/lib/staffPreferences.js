import { supabase } from './supabase'
import { NOTIFICATIONS_UPDATED_EVENT } from './notifications'

export const staffPreferenceDefaults = {
  onDuty: true,
  shareLocation: false,
  newAssignments: true,
  dispatchUpdates: true,
}

export async function loadStaffAlertSettings() {
  if (!supabase) return { preferences: staffPreferenceDefaults, seenAssignmentsAt: 0 }
  const { data: auth } = await supabase.auth.getUser()
  if (!auth?.user) return { preferences: staffPreferenceDefaults, seenAssignmentsAt: 0 }

  const { id } = auth.user
  const { data, error } = await supabase
    .from('users')
    .select('notification_preferences')
    .eq('id', id)
    .single()
  if (error) throw error

  const seenAssignmentsAt = Number(localStorage.getItem(`pw:staff-assignments-seen:${id}`)) || 0
  return {
    userId: id,
    preferences: { ...staffPreferenceDefaults, ...data?.notification_preferences?.staff },
    seenAssignmentsAt,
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
