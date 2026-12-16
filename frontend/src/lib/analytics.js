import { isActiveReportStage, isVerifiedWorkflowStage, loadAllReports, loadStaff } from './reports'
import { loadAllAdminUsers } from './adminUsers'
import { loadBarangays } from './barangays'
import { loadSchedules } from './schedules'
import { loadAnnouncements } from './announcements'

function countBy(rows, key) {
  const counts = {}
  rows.forEach((row) => {
    const value = typeof key === 'function' ? key(row) : row[key]
    if (value) counts[value] = (counts[value] ?? 0) + 1
  })
  return counts
}

function computeDailyTrends(reports, days = 30) {
  const result = []
  const now = new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const dateStr = d.toISOString().slice(0, 10)
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const dayReports = reports.filter((r) => (r.createdAt || '').slice(0, 10) === dateStr)
    result.push({
      date: label,
      rawDate: dateStr,
      reports: dayReports.length,
      active: dayReports.filter((r) => isActiveReportStage(r)).length,
      resolved: dayReports.filter((r) => r.tone === 'resolved').length,
    })
  }
  return result
}

// Admin overview aggregates: live totals and distributions (demo records excluded by default).
export async function loadAnalyticsOverview({ includeDemo = false } = {}) {
  const [allReports, allUsers, staff, barangays, schedules, announcements] = await Promise.all([
    loadAllReports().catch(() => []),
    loadAllAdminUsers().catch(() => []),
    loadStaff().catch(() => []),
    loadBarangays().catch(() => []),
    loadSchedules().catch(() => []),
    loadAnnouncements(100).catch(() => []),
  ])

  const demoReportsCount = allReports.filter((report) => report.isDemo).length
  const reports = includeDemo ? allReports : allReports.filter((report) => !report.isDemo)
  const visibleSchedules = includeDemo ? schedules : schedules.filter((item) => !item.isDemo)
  const visibleAnnouncements = includeDemo ? announcements : announcements.filter((item) => !item.isDemo)

  const byStatus = countBy(reports, (report) => report.tone)
  const byType = countBy(reports, (report) => report.outageType)
  const byBarangay = countBy(reports, (report) => report.barangay)
  const byStaff = countBy(reports, (report) => report.assignedStaffId)

  const todayKey = new Date().toISOString().slice(0, 10)
  const reportsToday = reports.filter((report) => (report.createdAt || '').slice(0, 10) === todayKey).length

  const activeIncidents = reports.filter((report) => isActiveReportStage(report)).length

  const recent = [
    ...reports.slice(0, 20).map((report) => ({
      type: 'Report',
      title: `${report.id} — ${report.outageType}`,
      detail: `${report.location} · ${report.status}`,
      when: report.updatedAt ?? report.createdAt,
    })),
    ...visibleSchedules.slice(0, 20).map((schedule) => ({
      type: 'Schedule',
      title: schedule.title,
      detail: `${schedule.barangay ? `Brgy. ${schedule.barangay} · ` : ''}${schedule.dateLabel} · ${schedule.timeLabel}`,
      when: schedule.date,
    })),
    ...visibleAnnouncements.slice(0, 20).map((announcement) => ({
      type: 'Announcement',
      title: announcement.title,
      detail: announcement.barangay ? `Brgy. ${announcement.barangay} · ${announcement.category}` : announcement.category,
      when: announcement.publishedAt,
    })),
  ]
    .filter((item) => item.when)
    .sort((a, b) => new Date(b.when) - new Date(a.when))
    .slice(0, 30)

  const dailyTrends = computeDailyTrends(reports, 30)

  const statusDistribution = [
    { status: 'submitted', label: 'Submitted', count: byStatus.submitted ?? 0, fill: '#d97706' },
    { status: 'verified', label: 'Verified', count: byStatus.verified ?? 0, fill: '#0284c7' },
    { status: 'dispatched', label: 'Dispatched', count: byStatus.dispatched ?? 0, fill: '#4f46e5' },
    { status: 'arrived', label: 'Arrived', count: byStatus.arrived ?? 0, fill: '#0d9488' },
    { status: 'resolved', label: 'Resolved', count: byStatus.resolved ?? 0, fill: '#16a34a' },
    { status: 'rejected', label: 'Rejected', count: byStatus.rejected ?? 0, fill: '#94a3b8' },
  ]

  const topBarangays = Object.entries(byBarangay)
    .map(([barangay, count]) => ({ barangay, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  const topTypes = Object.entries(byType)
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  const verifiedFieldCount = reports.filter((r) => isVerifiedWorkflowStage(r)).length

  return {
    totalUsers: allUsers.length,
    residentUsers: allUsers.filter((user) => user.role.toLowerCase() === 'resident').length,
    staffUsers: staff.length || allUsers.filter((user) => user.role.toLowerCase() === 'staff').length,
    adminUsers: allUsers.filter((user) => user.role.toLowerCase() === 'admin').length,
    reports: reports.length,
    demoReportsCount,
    includeDemo,
    reportsToday,
    pendingReports: byStatus.submitted ?? 0,
    verifiedReports: verifiedFieldCount,
    dispatchedReports: byStatus.dispatched ?? 0,
    arrivedReports: byStatus.arrived ?? 0,
    resolvedReports: byStatus.resolved ?? 0,
    rejectedReports: byStatus.rejected ?? 0,
    activeIncidents,
    barangays: barangays.length,
    publishedSchedules: visibleSchedules.filter((schedule) => schedule.status === 'published').length,
    announcements: visibleAnnouncements.length,
    byStatus,
    byType,
    byBarangay,
    byStaff,
    recent,
    dailyTrends,
    statusDistribution,
    topBarangays,
    topTypes,
  }
}
