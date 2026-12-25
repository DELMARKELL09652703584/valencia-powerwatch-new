import { workDetails, recordUpdate } from './workOrders'
import { submitArrivalCoords, validateArrivalPosition } from './arrival'
import { ensureOnlineSessionForSync, getResilientUserId } from './offlineSession'
import { dispatchExternalAlertNotice, wakeAlertQueue } from './pushAlerts'
import { distanceMeters } from './routing'
import { supabase } from './supabase'
import {
  enqueueOfflineAction,
  getOutboxItems,
  isOfflineNetworkError,
  isOnlineStatus,
  mergeStaffOfflineState,
  readCachedPortalItems,
  refreshOfflineQueueSnapshot,
  setOfflineQueueActiveUser,
  syncOfflineOutbox,
  toOfflinePendingReport,
  writeCachedPortalItems,
} from './offlineQueue'
import {
  deriveReportStage,
  getReportStageMeta,
  isActiveReportStage,
  isDemoRecord,
  isDispatchedOrArrivedStage,
  isVerifiedWorkflowStage,
  REPORT_STAGE_META,
  REPORT_STAGE_ORDER,
  REPORT_WORKFLOW_STAGES,
} from './reportStages'

const EVIDENCE_BUCKET = 'report-evidence'
const SIGNED_URL_TTL = 60 * 60

const outageLabels = {
  'line-fault': 'Line Fault',
  'transformer-issue': 'Transformer Issue',
  'weather-disturbance': 'Weather Disturbance',
  'power-supply-interruption': 'Power Supply Interruption',
  'equipment-related': 'Equipment-related',
  'scheduled-maintenance': 'Scheduled Maintenance',
  unknown: 'Unknown',
  other: 'Other',
  // Legacy values kept for reports submitted before the type list changed.
  'no-power': 'No power',
  flickering: 'Flickering lights',
  'damaged-line': 'Damaged line or pole',
}

const videoExtensions = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
}

export const priorityLabels = { low: 'Low', medium: 'Medium', high: 'High' }

export const reportPriorities = ['low', 'medium', 'high']

export {
  deriveReportStage,
  getReportStageMeta,
  isActiveReportStage,
  isDemoRecord,
  isDispatchedOrArrivedStage,
  isVerifiedWorkflowStage,
  REPORT_STAGE_META,
  REPORT_STAGE_ORDER,
  REPORT_WORKFLOW_STAGES,
}

let lastKnownUserId = null

function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

async function currentUserId() {
  const client = requireClient()
  const uid = await getResilientUserId(client, lastKnownUserId)
  if (uid) lastKnownUserId = uid
  return uid ?? null
}

async function signedUrls(paths) {
  if (!supabase || paths.length === 0) return {}

  const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL)
  if (error) return {}

  return Object.fromEntries(
    (data ?? [])
      .filter((item) => item.path && item.signedUrl)
      .map((item) => [item.path, item.signedUrl]),
  )
}

function photoPaths(rows) {
  return rows
    .flatMap((row) => (Array.isArray(row.photos) ? row.photos : []))
    .map((photo) => photo.path)
    .filter(Boolean)
}

function toReport(row, urls, arrivals = {}) {
  const createdAt = new Date(row.created_at)
  const arrivedAt = arrivals[row.id] ?? null
  const stage = deriveReportStage(row.master_reference ? { ...row, stage: row.linked_stage } : row, arrivedAt)
  const meta = getReportStageMeta(stage)
  const typeLabel = outageLabels[row.outage_type] ?? 'Power interruption'
  const hasCoordinates = row.latitude != null && row.longitude != null &&
    Number.isFinite(Number(row.latitude)) && Number.isFinite(Number(row.longitude)) &&
    Math.abs(Number(row.latitude)) <= 90 && Math.abs(Number(row.longitude)) <= 180

  return {
    id: row.reference,
    title: `${typeLabel} in Brgy. ${row.barangay}`,
    location: `Brgy. ${row.barangay}`,
    date: createdAt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    resolvedAt: row.resolved_at ?? (row.status === 'resolved' ? (row.updated_at ?? row.created_at) : null),
    staffArrivedAt: arrivedAt,
    staffRemarks: row.staff_remarks ?? '',
    restorationEta: row.restoration_eta ?? '',
    masterReference: row.master_reference ?? null,
    managed: Object.hasOwn(row, "master_reference"),
    isDuplicate: Boolean(row.is_duplicate),
    isDemo: isDemoRecord(row),
    rawStatus: row.status ?? 'pending',
    stage,
    status: meta.label,
    tone: stage,
    progress: meta.progress,
    statusSummary: meta.summary,
    assignedStaffId: row.assigned_staff_id ?? null,
    assignedTeamId: row.assigned_team_id ?? null,
    resolvedByStaffId: row.resolved_by_staff_id ?? null,
    description: `Reported at ${createdAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. ${meta.summary}`,
    outageType: typeLabel,
    outageTypeId: row.outage_type ?? '',
    issueTags: row.issue_tags ?? [],
    startedTime: row.started_time,
    notes: row.notes ?? '',
    barangay: row.barangay,
    landmark: row.landmark ?? '',
    pinnedLocation: row.pinned_location ?? '',
    pin: { x: row.pin_x, y: row.pin_y },
    pinSource: row.pin_source,
    coordinates: hasCoordinates
      ? { latitude: Number(row.latitude), longitude: Number(row.longitude), accuracy: row.accuracy }
      : null,
    photos: (Array.isArray(row.photos) ? row.photos : []).map((photo) => ({
      id: photo.path,
      label: photo.label,
      kind: photo.kind ?? 'image',
      dataUrl: urls[photo.path],
      uploadedBy: photo.uploadedBy,
      uploadedByName: photo.uploaded_by_name || photo.uploadedByName || null,
      teamName: photo.team_name || photo.teamName || null,
      uploadedAt: photo.uploaded_at || photo.uploadedAt || null,
      aiVerification: photo.ai_verification ?? null,
    })),
    priority: row.priority ?? 'medium',
    aiVerification: row.ai_metadata ?? (Array.isArray(row.photos) ? row.photos[0]?.ai_verification : null) ?? null,
  }
}

export const DUPLICATE_INCIDENT_RADIUS_METERS = 300

function normalizeBarangayName(value) {
  return String(value ?? '').trim().toLowerCase()
}

export function isActiveResidentReport(report) {
  return Boolean(report && isActiveReportStage(report))
}

export function findMatchingResidentIncident(existingReports, candidate) {
  if (!Array.isArray(existingReports) || !candidate) return null

  const targetBarangay = normalizeBarangayName(candidate.barangay)
  const targetOutageTypeId = candidate.outageTypeId || ''
  const hasTargetCoords =
    Number.isFinite(candidate.coordinates?.latitude) &&
    Number.isFinite(candidate.coordinates?.longitude)
  const targetCoords = hasTargetCoords
    ? [candidate.coordinates.latitude, candidate.coordinates.longitude]
    : null

  for (const report of existingReports) {
    if (!isActiveResidentReport(report)) continue

    if (
      targetBarangay &&
      targetOutageTypeId &&
      normalizeBarangayName(report.barangay) === targetBarangay &&
      report.outageTypeId === targetOutageTypeId
    ) {
      return { report, reason: 'same-barangay-type', distanceMeters: null }
    }

    if (
      targetCoords &&
      Number.isFinite(report.coordinates?.latitude) &&
      Number.isFinite(report.coordinates?.longitude)
    ) {
      const distance = distanceMeters(targetCoords, [
        report.coordinates.latitude,
        report.coordinates.longitude,
      ])
      if (distance <= DUPLICATE_INCIDENT_RADIUS_METERS) {
        return { report, reason: 'nearby-pin', distanceMeters: Math.round(distance) }
      }
    }
  }

  return null
}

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

// Resident map + home hero: non-rejected outage records only (no user_id, notes, landmark, or evidence).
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

// Only refresh the open review. Re-running AI on every update is unnecessary.
export async function refreshReview(reference) {
  const { data, error } = await supabase.from('reports').select('*').eq('reference', reference).single()
  if (error) throw error
  const [urls, arrivals, details] = await Promise.all([
    signedUrls(photoPaths([data])), reportArrivals([data]), workDetails([data]),
  ])
  return { ...toReport(data, urls, arrivals), ...details[data.id] }
}

// Admin: every resident report, newest first.
export async function loadAllReports({ review = false, operations = false } = {}) {
  if (!supabase) return []

  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw error

  const rows = (data ?? []).filter(row => review || !row.master_reference)
  const urls = await signedUrls(photoPaths(rows))
  const details = review || operations ? await workDetails(rows, review) : {}
  const names = await residentNames(rows)
  const arrivals = await reportArrivals(rows)
  return rows.map((row) => ({ ...toReport(row, urls, arrivals), ...details[row.id], residentName: names[row.user_id] ?? '' }))
}

// Older deployments may not have the optional arrival migration yet. Existing
// reports must remain readable until the administrator applies it.
async function reportArrivals(rows) {
  const ids = rows.map((row) => row.id).filter(Boolean)
  if (!ids.length) return {}
  const { data, error } = await supabase.from('report_arrivals')
    .select('report_id, arrived_at').in('report_id', ids).order('arrived_at', { ascending: false })
  if (error) return {}
  const arrivals = {}
  for (const arrival of data ?? []) {
    if (!arrivals[arrival.report_id]) arrivals[arrival.report_id] = arrival.arrived_at
  }
  return arrivals
}

// Collect display names for the report authors, keyed by auth user id.
async function residentNames(rows) {
  const userIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))]
  if (userIds.length === 0) return {}
  const { data: users } = await supabase.from('users').select('id, full_name, email').in('id', userIds)
  return Object.fromEntries((users ?? []).map((user) => [user.id, user.full_name || user.email || '']))
}

// Staff: reports assigned directly or to their team, newest first.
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
    // Report RLS includes the direct assignee and every authorized supporting team.
    const { data, error } = await supabase.from('reports').select('*').order('created_at', { ascending: false })

    if (error) throw error

    const rows = data ?? []
    // Rejected reports never reach the field crew.
    const assigned = rows.filter(row => row.status !== 'rejected' && (row.assigned_staff_id || row.assigned_team_id || row.status === 'resolved'))
    const names = await residentNames(assigned)
    const urls = await signedUrls(photoPaths(assigned))
    const arrivals = await reportArrivals(assigned)
    const details = await workDetails(assigned)
    const mapped = assigned.map(row => {
      const info = details[row.id]
      const finished = info?.order?.state === 'completed' && row.status === 'verified'
      const displayed = finished ? { ...row, status: 'resolved', resolved_at: info.order.changed_at } : row
      return { ...toReport(displayed, urls, arrivals), ...info, orderOnly: finished, residentName: names[row.user_id] ?? '' }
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

    const activity = Object.hasOwn(data, 'master_reference') && ['verified', 'resolved'].includes(data.status)
      ? await supabase.rpc('resident_repair_activity', { p_reference: reference }) : null
    const updates = activity?.data?.updates || []
    const paths = updates.flatMap(entry => entry.evidence.map(file => file.path))
    const urls = await signedUrls([...new Set([...photoPaths([data]), ...paths])])
    const arrivals = await reportArrivals([data])
    return {
      ...toReport(data, urls, arrivals),
      orders: activity?.data?.orders || [],
      updates: updates.map(entry => ({
        ...entry, evidence: entry.evidence.map(file => ({ ...file, dataUrl: urls[file.path] })),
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

function dataUrlToBlob(dataUrl, fallbackType = 'image/jpeg') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null
  const comma = dataUrl.indexOf(',')
  if (comma === -1) return null
  const header = dataUrl.slice(5, comma)
  const mimeMatch = header.match(/^([^;]+)/)
  const mime = mimeMatch?.[1] || fallbackType
  const payload = dataUrl.slice(comma + 1)
  const isBase64 = header.includes(';base64')
  const bytesString = isBase64 ? atob(payload) : decodeURIComponent(payload)
  const bytes = new Uint8Array(bytesString.length)
  for (let i = 0; i < bytesString.length; i += 1) {
    bytes[i] = bytesString.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

function validSubmittedIso(value) {
  if (!value) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}

async function uploadEvidence(userId, photos, operationId) {
  const uploaded = []

  try {
    for (const photo of photos) {
      const isVideo = photo.type?.startsWith('video/')
      const contentType = photo.type || 'image/jpeg'
      const extension = isVideo ? (videoExtensions[contentType] ?? 'mp4') : 'jpg'
      const fileId = operationId ? operationId + '-' + uploaded.length : crypto.randomUUID()
      const path = userId + '/' + fileId + '.' + extension
      const blob =
        photo.file ??
        photo.blob ??
        dataUrlToBlob(photo.dataUrl, contentType) ??
        await (await fetch(photo.dataUrl)).blob()
      const { error } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .upload(path, blob, { contentType })

      if (error && !(operationId && (String(error.statusCode) === '409' || error.error === 'Duplicate'))) throw error
      uploaded.push({ path, label: photo.label, kind: isVideo ? 'video' : 'image' })
    }

    return uploaded
  } catch (error) {
    if (!operationId && uploaded.length > 0) {
      await supabase.storage.from(EVIDENCE_BUCKET).remove(uploaded.map((photo) => photo.path))
    }
    throw error
  }
}

export async function addReport(data) {
  const userId = await currentUserId()
  if (!userId) throw new Error('You need to sign in again.')

  // Idempotent retry recovery: if an earlier sync already persisted this exact client_submission_id
  // right before connectivity dropped, return the stored report instead of creating duplicates.
  if (data.clientSubmissionId) {
    const { data: alreadySynced } = await supabase
      .from('reports')
      .select('*')
      .eq('client_submission_id', data.clientSubmissionId)
      .maybeSingle()
    if (alreadySynced) {
      const [urls, arrivals] = await Promise.all([
        signedUrls(photoPaths([alreadySynced])),
        reportArrivals([alreadySynced]),
      ])
      return toReport(alreadySynced, urls, arrivals)
    }
  }

  const uploadedPhotos = await uploadEvidence(userId, data.photos ?? [])
  if (uploadedPhotos.length > 0 && data.aiVerification) {
    uploadedPhotos[0].ai_verification = data.aiVerification
  }

  const submittedIso = validSubmittedIso(data.submittedAt)
  const basePayload = {
    user_id: userId,
    outage_type: data.outageTypeId,
    started_time: data.startedTime,
    notes: data.notes || null,
    barangay: data.barangay,
    landmark: data.landmark || null,
    pinned_location: data.pinnedLocation || null,
    priority: data.priority ?? 'medium',
    pin_x: data.pin.x,
    pin_y: data.pin.y,
    pin_source: data.pinSource,
    latitude: data.coordinates?.latitude ?? null,
    longitude: data.coordinates?.longitude ?? null,
    accuracy: data.coordinates?.accuracy ?? null,
    photos: uploadedPhotos,
    ...(submittedIso ? { created_at: submittedIso } : {}),
  }

  try {
    let insertPayload = { ...basePayload }
    if (data.issueTags?.length) insertPayload.issue_tags = data.issueTags
    if (data.aiVerification) insertPayload.ai_metadata = data.aiVerification
    if (data.clientSubmissionId) insertPayload.client_submission_id = data.clientSubmissionId
    if (data.submittedOffline) insertPayload.submitted_offline = true

    let { data: row, error, status: httpStatus } = await supabase
      .from('reports')
      .insert(insertPayload)
      .select('*')
      .single()

    // Graceful fallback if optional migration columns (ai_metadata, client_submission_id, submitted_offline) are absent
    if (error && /column .* does not exist|could not find .* column|PGRST204/i.test(error.message ?? '')) {
      const stripped = { ...insertPayload }
      if (/issue_tags/i.test(error.message)) delete stripped.issue_tags
      if (/ai_metadata/i.test(error.message)) delete stripped.ai_metadata
      if (/client_submission_id/i.test(error.message)) delete stripped.client_submission_id
      if (/submitted_offline/i.test(error.message)) delete stripped.submitted_offline
      const secondTry = await supabase
        .from('reports')
        .insert(Object.keys(stripped).length < Object.keys(insertPayload).length ? stripped : basePayload)
        .select('*')
        .single()
      row = secondTry.data
      error = secondTry.error
      httpStatus = secondTry.status
      if (error && /column .* does not exist|could not find .* column|PGRST204/i.test(error.message ?? '')) {
        const baselineTry = await supabase
          .from('reports')
          .insert(basePayload)
          .select('*')
          .single()
        row = baselineTry.data
        error = baselineTry.error
        httpStatus = baselineTry.status
      }
    }

    if (error && error.code === '23505' && data.clientSubmissionId) {
      const { data: existingRow } = await supabase
        .from('reports')
        .select('*')
        .eq('client_submission_id', data.clientSubmissionId)
        .maybeSingle()
      if (existingRow) {
        if (uploadedPhotos.length > 0) {
          await supabase.storage.from(EVIDENCE_BUCKET).remove(uploadedPhotos.map((photo) => photo.path))
        }
        return toReport(existingRow, {})
      }
    }

    if (error) {
      if (httpStatus && typeof error === 'object' && !error.status) {
        error.status = httpStatus
      }
      throw error
    }
    return toReport(row, {})
  } catch (error) {
    if (uploadedPhotos.length > 0) {
      await supabase.storage.from(EVIDENCE_BUCKET).remove(uploadedPhotos.map((photo) => photo.path))
    }
    throw error
  }
}

// Why an admin may see an empty report list: no session, or a role that is not 'admin'.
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

  const client = requireClient()
  const { data, error } = await client.from('users').select('id, full_name, email, role, position, is_active, team_id, notification_preferences').order('created_at', { ascending: false })
  if (error) return []

  return (data ?? []).filter((user) => (user.role || '').toLowerCase() === 'staff')
}

export async function updateReportStatus(reference, status, assignedStaffId, resolutionFiles = [], extra = {}) {
  const client = requireClient()
  const userId = await currentUserId()
  // A pre-upgrade IndexedDB entry has no order ID. RLS limits this lookup to
  // the signed-in crew. Never move a queued update from one order to another.
  if (extra.offlineActionId && !extra.orderId) {
    const { data, error } = await client.from('job_orders').select('id,reports!inner(reference)')
      .eq('reports.reference', reference).eq('state', 'assigned').limit(1)
    if (error && !['PGRST205', '42P01'].includes(error.code)) throw error
    if (data?.[0]?.id) {
      extra = {
        ...extra,
        orderId: data[0].id,
        updateId: isUuid(extra.offlineActionId) ? extra.offlineActionId : crypto.randomUUID(),
      }
    }
  }
  const uploaded = await uploadEvidence(userId, resolutionFiles, extra.updateId)
  if (extra.orderId) {
    const row = await recordUpdate(client, reference, status, extra, uploaded)
    return toReport(row, {})
  }

  // Tag resolution evidence with uploader attribution
  if (uploaded.length > 0) {
    uploaded.forEach((u) => {
      u.uploadedBy = 'staff'
      u.uploaded_by_id = userId
      if (extra.staffName) u.uploaded_by_name = extra.staffName
      if (extra.teamName) u.team_name = extra.teamName
      u.uploaded_at = new Date().toISOString()
    })
  }

  let photos
  if (uploaded.length > 0) {
    const { data: current } = await client
      .from('reports')
      .select('photos')
      .eq('reference', reference)
      .single()
    photos = [...(Array.isArray(current?.photos) ? current.photos : []), ...uploaded]
  }

  const basePayload = {
    status,
    ...(assignedStaffId !== undefined ? { assigned_staff_id: assignedStaffId ?? null } : {}),
    ...(extra.assignedTeamId !== undefined ? { assigned_team_id: extra.assignedTeamId || null } : {}),
    ...(status === 'resolved' ? { resolved_by_staff_id: userId } : {}),
    ...(photos ? { photos } : {}),
  }

  const extendedPayload = {
    ...basePayload,
    ...(extra.staffRemarks !== undefined ? { staff_remarks: extra.staffRemarks || null } : {}),
    ...(extra.restorationEta !== undefined ? { restoration_eta: extra.restorationEta || null } : {}),
    ...(status === 'resolved' ? { resolved_at: new Date().toISOString() } : {}),
  }

  let { data, error } = await client
    .from('reports')
    .update(extendedPayload)
    .eq('reference', reference)
    .select('*')
    .single()

  // Graceful fallback if optional migration columns aren't in DB yet
  if (error && ['42703', 'PGRST204'].includes(error.code) && (extra.staffRemarks !== undefined || extra.restorationEta !== undefined || status === 'resolved' || extra.assignedTeamId !== undefined)) {
    const retry = await client
      .from('reports')
      .update(basePayload)
      .eq('reference', reference)
      .select('*')
      .single()
    data = retry.data
    error = retry.error
  }

  if (error) {
    if (uploaded.length > 0) {
      await client.storage.from(EVIDENCE_BUCKET).remove(uploaded.map((photo) => photo.path))
    }
    throw error
  }

  if (!data.is_demo) wakeAlertQueue()
  if (status === 'resolved' || status === 'rejected') {
    await stopStaffLiveSharing(client)
  }

  const [urls, arrivals] = await Promise.all([
    signedUrls(photoPaths([data])),
    reportArrivals([data]),
  ])
  return toReport(data, urls, arrivals)
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim())
}

// Dispatch a report directly to a field team
export async function dispatchReportToTeam(reference, teamId, staffId = null) {
  const client = requireClient()
  const payload = {
    status: 'verified',
    assigned_team_id: teamId || null,
    ...(staffId !== undefined ? { assigned_staff_id: staffId || null } : {}),
  }

  const query = client.from('reports').update(payload)
  const filterQuery = isUuid(reference)
    ? query.eq('id', reference)
    : query.eq('reference', reference)

  let { data, error } = await filterQuery.select('*').single()

  // Fallback to RPC if direct table update has column-level grant or RLS restriction
  if (error) {
    const { data: rpcData, error: rpcError } = await client.rpc('dispatch_report_to_team', {
      p_reference: reference,
      p_team_id: teamId || null,
      p_staff_id: staffId || null,
    })
    if (!rpcError && rpcData) {
      data = rpcData
      error = null
    } else {
      throw error
    }
  }

  const [urls, arrivals] = await Promise.all([
    signedUrls(photoPaths([data])),
    reportArrivals([data]),
  ])
  const dispatchedReport = toReport(data, urls, arrivals)
  dispatchExternalAlertNotice({
    eventType: 'dispatch',
    barangay: dispatchedReport.barangay,
    reportReference: dispatchedReport.id,
    title: `Response team dispatched: ${dispatchedReport.id}`,
    body: `Brgy. ${dispatchedReport.barangay} — ${dispatchedReport.outageType}`,
    recipientUserIds: [staffId, data?.user_id].filter(Boolean),
  })
  return dispatchedReport
}

export async function setReportDuplicateFlag(reportId, flagged) {
  const client = requireClient()
  const { error } = await client.rpc('set_report_duplicate_flag', {
    p_report_id: reportId,
    p_flagged: Boolean(flagged),
  })
  if (error) throw error
}

export async function setReportDemoFlag(reportId, isDemo) {
  const client = requireClient()
  const { error } = await client.rpc('set_report_demo_flag', {
    p_report_id: reportId,
    p_is_demo: Boolean(isDemo),
  })
  if (!error) return

  // Graceful fallback if the hardening SQL migration has not run yet
  const query = client.from('reports').update({ is_demo: Boolean(isDemo) })
  const { error: directError } = await (isUuid(reportId)
    ? query.eq('id', reportId)
    : query.eq('reference', reportId))
  if (directError) throw directError
}

/** Stop active live GPS sharing when work finishes or navigation stops. */
export async function stopStaffLiveSharing(client = supabase) {
  if (!client) return
  try {
    await client.rpc('stop_staff_navigation_sharing')
  } catch {
    // Non-blocking cleanup for offline or legacy DB setups
  }
}

async function confirmAndNotify(client, reference, coords) {
  const arrival = await submitArrivalCoords(client, reference, coords)
  wakeAlertQueue()
  return arrival
}

function getOfflineExecutors() {
  return {
    addReport,
    confirmArrivalCoords: (payload) => confirmAndNotify(requireClient(), payload.reportId, payload.coords),
    updateReportStatus,
  }
}

export async function addReportOrQueue(data) {
  const userId = await currentUserId()
  if (!userId) throw new Error('You need to sign in again.')

  const submittedAt = validSubmittedIso(data?.submittedAt) || new Date().toISOString()
  const clientSubmissionId =
    data?.clientSubmissionId ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : null)

  const reportPayload = {
    ...data,
    submittedAt,
    ...(clientSubmissionId ? { clientSubmissionId } : {}),
  }

  if (!isOnlineStatus()) {
    const item = await enqueueOfflineAction({
      userId,
      kind: 'resident_report',
      payload: { ...reportPayload, submittedOffline: true },
    })
    return { queued: true, report: toOfflinePendingReport(item), queueItem: item }
  }

  try {
    const report = await addReport(reportPayload)
    return { queued: false, report }
  } catch (error) {
    if (!isOfflineNetworkError(error)) throw error
    const item = await enqueueOfflineAction({
      userId,
      kind: 'resident_report',
      payload: { ...reportPayload, submittedOffline: true },
    })
    return { queued: true, report: toOfflinePendingReport(item), queueItem: item }
  }
}

export async function confirmArrivalOrQueue(client = supabase, reportId, position, destination) {
  const activeClient = client || requireClient()
  const coords = validateArrivalPosition(position, destination)
  const capturedAt = new Date().toISOString()
  const userId = await currentUserId()

  if (!isOnlineStatus()) {
    if (!userId) throw new Error('You need to sign in again.')
    await enqueueOfflineAction({
      userId,
      kind: 'staff_arrival',
      payload: { reportId, coords, destination, capturedAt },
    })
    return { queued: true, arrivedAt: capturedAt }
  }

  try {
    const arrivedAt = await confirmAndNotify(activeClient, reportId, coords)
    return { queued: false, arrivedAt }
  } catch (error) {
    if (!isOfflineNetworkError(error) || !userId) throw error
    await enqueueOfflineAction({
      userId,
      kind: 'staff_arrival',
      payload: { reportId, coords, destination, capturedAt },
    })
    return { queued: true, arrivedAt: capturedAt }
  }
}

export async function updateReportStatusOrQueue(reference, status, assignedStaffId, resolutionFiles = [], extra = {}) {
  const userId = await currentUserId()

  if (extra.orderId && !extra.updateId) extra = { ...extra, updateId: crypto.randomUUID() }
  const queueUpdate = async () => {
    if (!userId) throw new Error('You need to sign in again.')
    await enqueueOfflineAction({
      userId,
      kind: 'staff_status_update',
      payload: { reference, status, assignedStaffId, resolutionFiles, extra },
    })
    if (status === 'resolved' || status === 'rejected') {
      await stopStaffLiveSharing()
    }
    return { queued: true, report: null }
  }

  if (!isOnlineStatus()) {
    return queueUpdate()
  }

  try {
    const report = await updateReportStatus(reference, status, assignedStaffId, resolutionFiles, extra)
    return { queued: false, report }
  } catch (error) {
    if (!isOfflineNetworkError(error) || !userId) throw error
    return queueUpdate()
  }
}

export async function syncPendingOfflineActions({ includeFailed = false } = {}) {
  const userId = await currentUserId()
  if (!userId) return { syncedCount: 0, failedCount: 0, remainingCount: 0, retryNeeded: false }

  const queued = await getOutboxItems(userId)
  const hasEligible = queued.some((item) => item.status === 'pending' || (includeFailed && item.status === 'failed'))
  if (!hasEligible) {
    await refreshOfflineQueueSnapshot(userId)
    return {
      syncedCount: 0,
      failedCount: queued.filter((item) => item.status === 'failed').length,
      remainingCount: queued.filter((item) => item.status === 'pending' || item.status === 'syncing').length,
      retryNeeded: false,
    }
  }

  if (isOnlineStatus() && supabase) {
    try {
      await ensureOnlineSessionForSync(supabase)
    } catch (error) {
      if (isOfflineNetworkError(error)) {
        await refreshOfflineQueueSnapshot(userId)
        const pendingCount = queued.filter((item) => item.status === 'pending' || item.status === 'syncing').length
        return { syncedCount: 0, failedCount: 0, remainingCount: pendingCount, retryNeeded: pendingCount > 0 }
      }
    }
  }

  const result = await syncOfflineOutbox({
    userId,
    includeFailed,
    executors: getOfflineExecutors(),
  })
  return {
    ...result,
    retryNeeded: result.remainingCount > 0,
  }
}

let autoSyncCleanup = null

export function startOfflineAutoSync(client = supabase) {
  if (typeof window === 'undefined' || autoSyncCleanup) return autoSyncCleanup ?? (() => {})

  let disposed = false
  let retryTimer = null
  let retryAttempt = 0

  const clearRetryTimer = () => {
    if (retryTimer) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  const scheduleRetry = () => {
    if (disposed || retryTimer || !isOnlineStatus()) return
    const delayMs = Math.min(60000, 5000 * (2 ** Math.min(retryAttempt, 3)))
    retryAttempt += 1
    retryTimer = setTimeout(() => {
      retryTimer = null
      flush()
    }, delayMs)
  }

  const flush = () => {
    clearRetryTimer()
    if (!isOnlineStatus()) {
      currentUserId()
        .then((uid) => refreshOfflineQueueSnapshot(uid))
        .catch(() => {})
      return
    }
    syncPendingOfflineActions()
      .then((result) => {
        if (disposed) return
        if (result?.remainingCount > 0 || result?.retryNeeded) {
          scheduleRetry()
        } else {
          retryAttempt = 0
        }
      })
      .catch(() => {
        if (!disposed && isOnlineStatus()) scheduleRetry()
      })
  }

  const handleOnline = () => {
    retryAttempt = 0
    flush()
  }
  const handleVisibility = () => {
    if (document.visibilityState === 'visible') flush()
  }

  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOnline)
  document.addEventListener('visibilitychange', handleVisibility)

  let authSub = null
  if (client?.auth) {
    getResilientUserId(client, lastKnownUserId)
      .then((uid) => {
        if (disposed) return
        if (uid) lastKnownUserId = uid
        return setOfflineQueueActiveUser(uid).then(() => {
          if (uid && isOnlineStatus()) flush()
        })
      })
      .catch(() => {})

    const { data } = client.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null
      if (event === 'SIGNED_OUT') {
        lastKnownUserId = null
        clearRetryTimer()
        setOfflineQueueActiveUser(null)
        return
      }
      if (uid) {
        lastKnownUserId = uid
        setOfflineQueueActiveUser(uid).then(() => {
          if (isOnlineStatus()) flush()
        })
      }
    })
    authSub = data?.subscription ?? null
  }

  autoSyncCleanup = () => {
    disposed = true
    clearRetryTimer()
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOnline)
    document.removeEventListener('visibilitychange', handleVisibility)
    authSub?.unsubscribe()
    autoSyncCleanup = null
  }

  return autoSyncCleanup
}
