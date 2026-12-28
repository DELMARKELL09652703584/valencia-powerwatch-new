import { normalizeBarangayName } from '../formatters'
import { deriveReportStage, getReportStageMeta, isActiveReportStage, isDemoRecord } from '../reportStages'
import { distanceMeters } from '../routing'
import { supabase } from '../supabase'
import { DUPLICATE_INCIDENT_RADIUS_METERS, outageLabels } from './constants'

/** Maps a database report row, signed asset URLs, and arrival timestamps into the UI model. */
export function toReport(row, urls, arrivals = {}) {
  const createdAt = new Date(row.created_at)
  const arrivedAt = arrivals[row.id] ?? null
  const stage = deriveReportStage(
    row.master_reference ? { ...row, stage: row.linked_stage } : row,
    arrivedAt,
  )
  const meta = getReportStageMeta(stage)
  const typeLabel = outageLabels[row.outage_type] ?? 'Power interruption'
  const hasCoordinates =
    row.latitude != null &&
    row.longitude != null &&
    Number.isFinite(Number(row.latitude)) &&
    Number.isFinite(Number(row.longitude)) &&
    Math.abs(Number(row.latitude)) <= 90 &&
    Math.abs(Number(row.longitude)) <= 180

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
    managed: Object.hasOwn(row, 'master_reference'),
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
    purok: row.purok ?? '',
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
    aiVerification:
      row.ai_metadata ?? (Array.isArray(row.photos) ? row.photos[0]?.ai_verification : null) ?? null,
  }
}

export function isActiveResidentReport(report) {
  return Boolean(report && isActiveReportStage(report))
}

/** Detects whether a resident submission matches an active incident by area/type or pin radius. */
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

// Older deployments may omit the arrival migration; preserve report reads until migrated.
export async function reportArrivals(rows) {
  const ids = rows.map((row) => row.id).filter(Boolean)
  if (!ids.length) return {}
  const { data, error } = await supabase
    .from('report_arrivals')
    .select('report_id, arrived_at')
    .in('report_id', ids)
    .order('arrived_at', { ascending: false })
  if (error) return {}

  const arrivals = {}
  for (const arrival of data ?? []) {
    if (!arrivals[arrival.report_id]) arrivals[arrival.report_id] = arrival.arrived_at
  }
  return arrivals
}

/** Collects author display names keyed by auth user id. */
export async function residentNames(rows) {
  const userIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))]
  if (userIds.length === 0) return {}
  const { data: users } = await supabase.from('users').select('id, full_name, email').in('id', userIds)
  return Object.fromEntries((users ?? []).map((user) => [user.id, user.full_name || user.email || '']))
}
