import {
  getOutboxItems,
  isOfflineNetworkError,
  isOnlineStatus,
  mergeStaffOfflineState,
  readCachedPortalItems,
  toOfflinePendingReport,
  writeCachedPortalItems,
} from '../offlineQueue'
import { deriveReportStage, getReportStageMeta, isDemoRecord } from '../reportStages'
import { requireSupabaseClient, supabase } from '../supabase'
import { workDetails } from '../workOrders'
import { currentUserId, outageLabels, photoPaths, signedUrls } from './constants'
import { isActiveResidentReport, reportArrivals, residentNames, toReport } from './normalize'

export async function loadActiveResidentReports() {
  if (!supabase) return []
  const userId = await currentUserId()
  if (!userId) return []

  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(`resident_reports:${userId}`)
    return (cached ?? []).filter(isActiveResidentReport)
  }

  try {
    const { data, error } = await supabase
      .from('reports')
      .select('id, reference, outage_type, barangay, status, latitude, longitude, created_at')
      .eq('user_id', userId)
      .in('status', ['pending', 'verified'])
      .order('created_at', { ascending: false })

    if (error) throw error
    return (data ?? []).map((row) => toReport(row, {}))
  } catch (error) {
    if (isOfflineNetworkError(error)) {
      const cached = await readCachedPortalItems(`resident_reports:${userId}`)
      return (cached ?? []).filter(isActiveResidentReport)
    }
    throw error
  }
}

export async function loadReports() {
  if (!supabase) return []
  const userId = await currentUserId()
  if (!userId) return []

  const queuedItems = await getOutboxItems(userId)
  const pendingOfflineReports = queuedItems
    .filter((item) => item.kind === 'resident_report')
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(toOfflinePendingReport)

  const cacheKey = `resident_reports:${userId}`
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    if (cached !== null || pendingOfflineReports.length > 0) {
      return [...pendingOfflineReports, ...(cached ?? [])]
    }
  }

  try {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) throw error

    const rows = data ?? []
    const urls = await signedUrls(photoPaths(rows))
    const arrivals = await reportArrivals(rows)
    const liveReports = rows.map((row) => toReport(row, urls, arrivals))
    await writeCachedPortalItems(cacheKey, liveReports)
    return [...pendingOfflineReports, ...liveReports]
  } catch (error) {
    if (isOfflineNetworkError(error)) {
      const cached = await readCachedPortalItems(cacheKey)
      if (cached !== null || pendingOfflineReports.length > 0) {
        return [...pendingOfflineReports, ...(cached ?? [])]
      }
    }
    throw error
  }
}

/** Public map & home outage feed using PII-free view records only. */
export async function loadPublicOutages() {
  if (!supabase) return []

  const cacheKey = 'public_outages'
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return cached ?? []
  }

  try {
    let { data, error } = await supabase
      .from('public_outage_map')
      .select('reference, barangay, outage_type, status, stage, priority, is_demo, created_at, updated_at, resolved_at, latitude, longitude')
      .order('updated_at', { ascending: false })

    // Backward-compatible fallback for deployments running the previous public_outage_map view definition.
    if (error && (error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist/i.test(error.message ?? ''))) {
      const legacy = await supabase
        .from('public_outage_map')
        .select('id, reference, barangay, outage_type, status, created_at, updated_at, latitude, longitude')
        .order('updated_at', { ascending: false })
      data = legacy.data
      error = legacy.error
    }

    if (error) throw error

    const mapped = (data ?? []).map((row) => {
      const stage = deriveReportStage(row)
      const meta = getReportStageMeta(stage)
      const hasCoordinates = row.latitude !== null && row.longitude !== null
      return {
        id: row.reference,
        reference: row.reference,
        barangay: row.barangay,
        outageType: outageLabels[row.outage_type] ?? 'Power interruption',
        priority: row.priority ?? 'medium',
        isDemo: isDemoRecord(row),
        rawStatus: row.status ?? 'pending',
        stage,
        status: meta.label,
        tone: stage,
        progress: meta.progress,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        resolvedAt: row.resolved_at ?? null,
        coordinates: hasCoordinates
          ? { latitude: Number(row.latitude), longitude: Number(row.longitude) }
          : null,
      }
    })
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

/** Refreshes a single open incident review dialog without reloading the full table. */
export async function refreshReview(reference) {
  const { data, error } = await supabase.from('reports').select('*').eq('reference', reference).single()
  if (error) throw error
  const [urls, arrivals, details] = await Promise.all([
    signedUrls(photoPaths([data])),
    reportArrivals([data]),
    workDetails([data]),
  ])
  return { ...toReport(data, urls, arrivals), ...details[data.id] }
}

/** Admin loader for all resident reports, optionally enriched with review/work-order details. */
export async function loadAllReports({ review = false, operations = false } = {}) {
  if (!supabase) return []

  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw error

  const rows = (data ?? []).filter((row) => review || !row.master_reference)
  const urls = await signedUrls(photoPaths(rows))
  const details = review || operations ? await workDetails(rows, review) : {}
  const names = await residentNames(rows)
  const arrivals = await reportArrivals(rows)
  return rows.map((row) => ({
    ...toReport(row, urls, arrivals),
    ...details[row.id],
    residentName: names[row.user_id] ?? '',
  }))
}

/** Staff loader for reports assigned directly or to the crew member's team. */
export async function loadAssignedReports() {
  if (!supabase) return []
  const userId = await currentUserId()
  if (!userId) return []

  const queuedItems = await getOutboxItems(userId)
  const cacheKey = `staff_assigned_reports:${userId}`

  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return mergeStaffOfflineState(cached ?? [], queuedItems)
  }

  try {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw error

    const rows = data ?? []
    // Rejected reports never reach field crews.
    const assigned = rows.filter(
      (row) => row.status !== 'rejected' && (row.assigned_staff_id || row.assigned_team_id || row.status === 'resolved'),
    )
    const names = await residentNames(assigned)
    const urls = await signedUrls(photoPaths(assigned))
    const arrivals = await reportArrivals(assigned)
    const details = await workDetails(assigned)
    const mapped = assigned.map((row) => {
      const info = details[row.id]
      const finished = info?.order?.state === 'completed' && row.status === 'verified'
      const displayed = finished
        ? { ...row, status: 'resolved', resolved_at: info.order.changed_at }
        : row
      return {
        ...toReport(displayed, urls, arrivals),
        ...info,
        orderOnly: finished,
        residentName: names[row.user_id] ?? '',
      }
    })
    await writeCachedPortalItems(cacheKey, mapped)
    return mergeStaffOfflineState(mapped, queuedItems)
  } catch (error) {
    if (isOfflineNetworkError(error)) {
      const cached = await readCachedPortalItems(cacheKey)
      return mergeStaffOfflineState(cached ?? [], queuedItems)
    }
    throw error
  }
}

export async function loadReport(reference) {
  if (!supabase) return null
  const userId = await currentUserId()
  if (!userId) return null

  const queuedItems = await getOutboxItems(userId)
  const queuedMatch = queuedItems.find(
    (item) => item.kind === 'resident_report' && (item.offlineReference === reference || item.id === reference),
  )
  if (queuedMatch) {
    return toOfflinePendingReport(queuedMatch)
  }

  const cacheKey = `resident_reports:${userId}`
  if (!isOnlineStatus()) {
    const cached = await readCachedPortalItems(cacheKey)
    return (cached ?? []).find((item) => item.id === reference) ?? null
  }

  try {
    const { data, error } = await supabase
      .from('reports')
      .select('*')
      .eq('user_id', userId)
      .eq('reference', reference)
      .maybeSingle()

    if (error) throw error
    if (!data) return null

    const activity =
      Object.hasOwn(data, 'master_reference') && ['verified', 'resolved'].includes(data.status)
        ? await supabase.rpc('resident_repair_activity', { p_reference: reference })
        : null
    const updates = activity?.data?.updates || []
    const paths = updates.flatMap((entry) => entry.evidence.map((file) => file.path))
    const urls = await signedUrls([...new Set([...photoPaths([data]), ...paths])])
    const arrivals = await reportArrivals([data])
    return {
      ...toReport(data, urls, arrivals),
      orders: activity?.data?.orders || [],
      updates: updates.map((entry) => ({
        ...entry,
        evidence: entry.evidence.map((file) => ({ ...file, dataUrl: urls[file.path] })),
      })),
    }
  } catch (error) {
    if (isOfflineNetworkError(error)) {
      const cached = await readCachedPortalItems(cacheKey)
      return (cached ?? []).find((item) => item.id === reference) ?? null
    }
    throw error
  }
}

export async function getAdminAccess() {
  if (!supabase) return { configured: false, signedIn: false, email: '', role: '' }

  const { data: sessionData } = await supabase.auth.getSession()
  const user = sessionData?.session?.user
  if (!user) return { configured: true, signedIn: false, email: '', role: '' }

  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
  return { configured: true, signedIn: true, email: user.email ?? '', role: profile?.role ?? '' }
}

export async function loadStaff() {
  if (!supabase) return []

  const client = requireSupabaseClient()
  const { data, error } = await client
    .from('users')
    .select('id, full_name, email, role, position, is_active, team_id, notification_preferences')
    .order('created_at', { ascending: false })
  if (error) return []

  return (data ?? []).filter((user) => (user.role || '').toLowerCase() === 'staff')
}
