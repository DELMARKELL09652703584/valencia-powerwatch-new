import { dispatchExternalAlertNotice, wakeAlertQueue } from '../pushAlerts'
import { requireSupabaseClient, supabase } from '../supabase'
import { recordUpdate } from '../workOrders'
import {
  EVIDENCE_BUCKET,
  currentUserId,
  isUuid,
  photoPaths,
  signedUrls,
  uploadEvidence,
  validSubmittedIso,
} from './constants'
import { reportArrivals, toReport } from './normalize'

/** Creates a resident outage report online with idempotent clientSubmissionId recovery. */
export async function addReport(data) {
  const userId = await currentUserId()
  if (!userId) throw new Error('You need to sign in again.')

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
    purok: data.purok || null,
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
    const insertPayload = { ...basePayload }
    if (data.issueTags?.length) insertPayload.issue_tags = data.issueTags
    if (data.aiVerification) insertPayload.ai_metadata = data.aiVerification
    if (data.clientSubmissionId) insertPayload.client_submission_id = data.clientSubmissionId
    if (data.submittedOffline) insertPayload.submitted_offline = true

    let { data: row, error, status: httpStatus } = await supabase
      .from('reports')
      .insert(insertPayload)
      .select('*')
      .single()

    // Graceful fallback if optional migration columns (ai_metadata, client_submission_id, submitted_offline) are absent.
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

/** Transitions a report status and optionally attaches staff progress remarks, ETA, and photos. */
export async function updateReportStatus(reference, status, assignedStaffId, resolutionFiles = [], extra = {}) {
  const client = requireSupabaseClient()
  const userId = await currentUserId()

  // A pre-upgrade IndexedDB entry lacks an order ID; resolve active order safely via RLS.
  if (extra.offlineActionId && !extra.orderId) {
    const { data, error } = await client
      .from('job_orders')
      .select('id,reports!inner(reference)')
      .eq('reports.reference', reference)
      .eq('state', 'assigned')
      .limit(1)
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

  if (
    error &&
    ['42703', 'PGRST204'].includes(error.code) &&
    (extra.staffRemarks !== undefined ||
      extra.restorationEta !== undefined ||
      status === 'resolved' ||
      extra.assignedTeamId !== undefined)
  ) {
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

/** Dispatches a verified report directly to a field team (and optional crew member). */
export async function dispatchReportToTeam(reference, teamId, staffId = null) {
  const client = requireSupabaseClient()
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
  const client = requireSupabaseClient()
  const { error } = await client.rpc('set_report_duplicate_flag', {
    p_report_id: reportId,
    p_flagged: Boolean(flagged),
  })
  if (error) throw error
}

export async function setReportDemoFlag(reportId, isDemo) {
  const client = requireSupabaseClient()
  const { error } = await client.rpc('set_report_demo_flag', {
    p_report_id: reportId,
    p_is_demo: Boolean(isDemo),
  })
  if (!error) return

  const query = client.from('reports').update({ is_demo: Boolean(isDemo) })
  const { error: directError } = await (isUuid(reportId)
    ? query.eq('id', reportId)
    : query.eq('reference', reportId))
  if (directError) throw directError
}

/** Stops live GPS sharing when navigation completes or resolves. */
export async function stopStaffLiveSharing(client = supabase) {
  if (!client) return
  try {
    await client.rpc('stop_staff_navigation_sharing')
  } catch {
    // Non-blocking cleanup for offline or legacy DB setups
  }
}
