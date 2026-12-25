import { supabase } from './supabase'
import { isOfflineNetworkError, isOnlineStatus, readCachedPortalItems, writeCachedPortalItems } from './offlineQueue'
import { dispatchExternalAlertNotice } from './pushAlerts'
import { isDemoRecord } from './reportStages'

const apiUrl = import.meta.env?.VITE_POWERWATCH_API_URL?.trim().replace(/\/+$/, '')
const announcementColumns = 'id, title, body, barangay, category, published_at, created_at, is_demo'

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

function toAnnouncement(row) {
  return {
    id: row.id,
    title: row.title ?? '',
    body: row.body ?? '',
    barangay: row.barangay ?? null,
    category: row.category ?? 'general',
    publishedAt: row.published_at,
    createdAt: row.created_at,
    isDemo: isDemoRecord(row),
  }
}

function announcementRow(form) {
  const title = typeof form.title === 'string' ? form.title.trim() : ''
  const body = typeof form.body === 'string' ? form.body.trim() : ''
  if (!title) throw new Error('Enter a title.')
  if (!body) throw new Error('Enter the advisory message.')

  return {
    title,
    body,
    barangay: typeof form.barangay === 'string' && form.barangay.trim() ? form.barangay.trim() : null,
    category: ['advisory', 'maintenance', 'restoration', 'general'].includes(form.category)
      ? form.category
      : 'general',
  }
}

// Resident and admin: published advisories, newest first — readable by everyone.
export async function loadAnnouncements(limit = 20) {
  const cacheKey = `announcements:${limit}`
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return cached ?? []
  }

  try {
    if (apiUrl) {
      try {
        const response = await fetch(`${apiUrl}/api/announcements?limit=${encodeURIComponent(limit)}`, {
          credentials: 'omit',
          signal: AbortSignal.timeout(4000),
        })
        if (!response.ok) throw new Error('The advisory API is unavailable.')

        const { announcements } = await response.json()
        if (!Array.isArray(announcements)) throw new Error('Invalid advisory API response.')
        const mapped = announcements.map(toAnnouncement)
        await writeCachedPortalItems(cacheKey, mapped)
        return mapped
      } catch (error) {
        if (!supabase) throw error
        // Static deployments can still read the same advisories through Supabase.
      }
    }

    if (!supabase) return []

    const { data, error } = await supabase
      .from('announcements')
      .select(announcementColumns)
      .order('published_at', { ascending: false })
      .limit(limit)

    if (error) throw error
    const mapped = (data ?? []).map(toAnnouncement)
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

export async function createAnnouncement(form) {
  const client = requireClient()
  const payload = announcementRow(form)

  const { data, error } = form.draftId
    ? await client.rpc('decide_advisory', { p_draft: form.draftId, p_publish: true, p_title: payload.title, p_body: payload.body })
    : await client.from('announcements').insert(payload).select(announcementColumns).single()

  if (error) throw error
  const created = toAnnouncement(data)
  if (!created.isDemo && !form.isDemo && ['advisory', 'maintenance', 'restoration'].includes(created.category)) {
    dispatchExternalAlertNotice({
      eventType: created.category === 'maintenance' ? 'scheduled_advisory' : 'emergency_advisory',
      barangay: created.barangay,
      title: created.title,
      body: created.body,
    })
  }
  return created
}

export async function updateAnnouncement(id, form) {
  const client = requireClient()
  const payload = announcementRow(form)

  const { data, error } = await client
    .from('announcements')
    .update(payload)
    .eq('id', id)
    .select(announcementColumns)
    .single()

  if (error) throw error
  const created = toAnnouncement(data)
  if (!created.isDemo && !form.isDemo && ['advisory', 'maintenance', 'restoration'].includes(created.category)) {
    dispatchExternalAlertNotice({
      eventType: created.category === 'maintenance' ? 'scheduled_advisory' : 'emergency_advisory',
      barangay: created.barangay,
      title: created.title,
      body: created.body,
    })
  }
  return created
}

export async function deleteAnnouncement(id) {
  const client = requireClient()
  const { error } = await client.from('announcements').delete().eq('id', id)
  if (error) throw error
}
