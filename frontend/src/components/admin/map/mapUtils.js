import L from 'leaflet'
import { formatRelativeTime } from '../../../lib/formatters'
import {
  isActiveReportStage,
  isVerifiedWorkflowStage,
  REPORT_STAGE_META,
  REPORT_STAGE_ORDER,
} from '../../../lib/reportStages'

export const STATUS_ORDER = REPORT_STAGE_ORDER
export const statusMeta = REPORT_STAGE_META

/** Return true when a team object carries finite latitude and longitude numbers. */
export function hasValidLocation(team) {
  const loc = team?.lastKnownLocation
  return Boolean(loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude))
}

/** Shared relative-time formatter capped at 1 day for live map ping badges. */
export function formatMapPingAge(dateString, nowMs) {
  return formatRelativeTime(dateString, { nowMs, fallback: 'Just now', maxDays: 1 })
}

export function makeReportIcon(color) {
  return L.divIcon({
    className: '',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -8],
    html: `<div style="width:16px;height:16px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 5px rgba(15,23,42,.35);"></div>`,
  })
}

export const reportIcons = Object.fromEntries(
  STATUS_ORDER.map((status) => [status, makeReportIcon(statusMeta[status].color)]),
)

/** Build the Leaflet marker icon for a field team truck ("Aha na sila"). */
export function makeTeamIcon(team, isTracked = false) {
  const isDispatched = team.status === 'dispatched'
  const isAvailable = team.status === 'available'
  const bg = isTracked ? '#24449a' : isDispatched ? '#2563eb' : isAvailable ? '#16a34a' : '#64748b'

  const truckSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`

  const pingHtml = isTracked || isDispatched
    ? `<span style="position:absolute;inset:-4px;border-radius:9999px;background:#3b82f6;opacity:0.6;animation:ping 1.5s cubic-bezier(0,0,.2,1) infinite;"></span>`
    : ''

  const borderStyle = isTracked
    ? 'border:3px solid #ffd500;box-shadow:0 0 0 4px rgba(36,68,154,0.28), 0 4px 12px rgba(0,0,0,0.4);'
    : 'border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.35);'

  const safeName = (team.name || 'Team').replace(/"/g, '&quot;')

  return L.divIcon({
    className: 'team-leaflet-marker',
    iconSize: [38, 48],
    iconAnchor: [19, 20],
    popupAnchor: [0, -22],
    html: `
      <div style="position:relative;display:flex;flex-direction:column;align-items:center;cursor:pointer;">
        <div style="position:relative;width:36px;height:36px;border-radius:50%;background:${bg};${borderStyle}display:flex;align-items:center;justify-content:center;">
          ${pingHtml}
          ${truckSvg}
        </div>
        <div style="margin-top:3px;background:${isTracked ? '#24449a' : 'rgba(15,23,42,0.92)'};color:#ffffff;font-size:10px;font-weight:700;padding:1px 6px;border-radius:6px;box-shadow:0 2px 5px rgba(0,0,0,0.3);white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;">
          ${safeName}
        </div>
      </div>
    `,
  })
}

/** Group active (non-resolved, non-rejected) reports by assigned field team ID. */
export function groupActiveTeamReports(teams, reports) {
  const memberToTeamId = {}
  teams.forEach((team) => {
    ;(team.members || []).forEach((member) => {
      memberToTeamId[member.id] = team.id
    })
  })

  const map = {}
  reports.forEach((report) => {
    if (!isActiveReportStage(report.tone)) return
    const ids = report.teamIds?.length ? report.teamIds : [report.assignedTeamId || memberToTeamId[report.assignedStaffId]]
    for (const id of ids.filter(Boolean)) {
      if (!map[id]) map[id] = []
      map[id].push(report)
    }
  })

  // Prioritize verified/dispatched/arrived workflow reports ahead of raw submissions.
  Object.values(map).forEach((list) => {
    list.sort((a, b) => {
      if (a.tone === b.tone) return 0
      return isVerifiedWorkflowStage(a.tone) && !isVerifiedWorkflowStage(b.tone) ? -1 : 1
    })
  })

  return map
}
