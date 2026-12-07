/**
 * Canonical 5-stage report lifecycle shared across User, Admin, and Staff portals:
 * Submitted -> Verified -> Dispatched -> Arrived -> Resolved (+ Rejected).
 */

export const REPORT_WORKFLOW_STAGES = [
  'submitted',
  'verified',
  'dispatched',
  'arrived',
  'resolved',
]

export const REPORT_STAGE_ORDER = [
  'submitted',
  'verified',
  'dispatched',
  'arrived',
  'resolved',
  'rejected',
]

export const REPORT_STAGE_META = {
  submitted: {
    key: 'submitted',
    dbStatus: 'pending',
    label: 'Submitted',
    progress: 1,
    color: '#d97706',
    badgeClass: 'bg-[#fff1a8] text-brand-warning',
    summary: 'Waiting for administrator verification.',
    staffCaption: 'Step 1 of 5 · Submitted — awaiting verification',
  },
  verified: {
    key: 'verified',
    dbStatus: 'verified',
    label: 'Verified',
    progress: 2,
    color: '#2563eb',
    badgeClass: 'bg-[#e5e9f6] text-brand-blue',
    summary: 'Verified and awaiting field dispatch.',
    staffCaption: 'Step 2 of 5 · Verified — ready for dispatch',
  },
  dispatched: {
    key: 'dispatched',
    dbStatus: 'verified',
    label: 'Dispatched',
    progress: 3,
    color: '#1d4ed8',
    badgeClass: 'bg-blue-100 text-blue-800',
    summary: 'Dispatched — field crew assigned and responding.',
    staffCaption: 'Step 3 of 5 · Dispatched — crew en route',
  },
  arrived: {
    key: 'arrived',
    dbStatus: 'verified',
    label: 'Arrived',
    progress: 4,
    color: '#0f766e',
    badgeClass: 'bg-teal-100 text-teal-800',
    summary: 'Arrived — field staff confirmed arrival at the reported pin.',
    staffCaption: 'Step 4 of 5 · Arrived — crew on site',
  },
  resolved: {
    key: 'resolved',
    dbStatus: 'resolved',
    label: 'Resolved',
    progress: 5,
    color: '#16a34a',
    badgeClass: 'bg-[#d9f9e8] text-[#137a48]',
    summary: 'This report has been resolved.',
    staffCaption: 'Step 5 of 5 · Resolved',
  },
  rejected: {
    key: 'rejected',
    dbStatus: 'rejected',
    label: 'Rejected',
    progress: 0,
    color: '#dc2626',
    badgeClass: 'bg-red-50 text-[#b42318]',
    summary: 'An administrator rejected this report.',
    staffCaption: 'Closed · Rejected',
  },
}

const LEGACY_ALIASES = {
  pending: 'submitted',
}

/** Normalize a raw stage/tone string or report object to a canonical stage key. */
export function normalizeStageKey(stageOrReport) {
  const raw =
    typeof stageOrReport === 'string'
      ? stageOrReport
      : stageOrReport?.stage ?? stageOrReport?.tone ?? stageOrReport?.status ?? 'submitted'
  const lower = String(raw || 'submitted').trim().toLowerCase()
  const mapped = LEGACY_ALIASES[lower] ?? lower
  return REPORT_STAGE_META[mapped] ? mapped : 'submitted'
}

/** Derive the unified 5-stage key from database row fields and arrival timestamp. */
export function deriveReportStage(row, arrivedAt = null) {
  const dbStatus = String(row?.status ?? 'pending').trim().toLowerCase()
  if (dbStatus === 'rejected') return 'rejected'
  if (dbStatus === 'resolved') return 'resolved'

  if (dbStatus === 'verified') {
    const precomputed = String(row?.stage ?? '').trim().toLowerCase()
    const hasArrival = Boolean(arrivedAt || row?.staff_arrived_at || row?.staffArrivedAt || precomputed === 'arrived')
    if (hasArrival) return 'arrived'

    const hasAssignment = Boolean(
      row?.assigned_staff_id ||
        row?.assignedStaffId ||
        row?.assigned_team_id ||
        row?.assignedTeamId ||
        precomputed === 'dispatched',
    )
    if (hasAssignment) return 'dispatched'

    return 'verified'
  }

  return 'submitted'
}

/** Return full metadata object for any stage key, legacy tone, or mapped report. */
export function getReportStageMeta(stageOrReport) {
  const key = normalizeStageKey(stageOrReport)
  return REPORT_STAGE_META[key]
}

/** True for open incident stages (`submitted`, `verified`, `dispatched`, `arrived`). */
export function isActiveReportStage(stageOrReport) {
  const key = normalizeStageKey(stageOrReport)
  return key !== 'resolved' && key !== 'rejected'
}

/** True while work is verified/coordinated in the field (`verified`, `dispatched`, `arrived`). */
export function isVerifiedWorkflowStage(stageOrReport) {
  const key = normalizeStageKey(stageOrReport)
  return key === 'verified' || key === 'dispatched' || key === 'arrived'
}

/** True when a crew is actively dispatched or already on site. */
export function isDispatchedOrArrivedStage(stageOrReport) {
  const key = normalizeStageKey(stageOrReport)
  return key === 'dispatched' || key === 'arrived'
}

const DEMO_TEXT_MARKER = /^\s*(?:\[demo\]|\[sample\]|demo:|sample:)/i

/**
 * Identify whether a record is marked as demo/sample test data.
 * Supports both explicit `is_demo`/`isDemo` columns and fallback `[DEMO]`/`[SAMPLE]` prefixes.
 */
export function isDemoRecord(row) {
  if (!row) return false
  if (row.is_demo === true || row.isDemo === true) return true
  const fields = [row.reference, row.id, row.title, row.notes, row.description]
  return fields.some((value) => typeof value === 'string' && DEMO_TEXT_MARKER.test(value))
}
