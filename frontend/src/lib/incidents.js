import { distanceMeters } from './routing.js'

export function sameIncident(root, other) {
  if (!root || !other || root.id === other.id || root.masterReference || other.masterReference ||
      root.isDemo !== other.isDemo || !['pending', 'verified'].includes(root.rawStatus) ||
      other.rawStatus !== 'pending' || other.assignedTeamId || other.assignedStaffId ||
      root.barangay.trim().toLowerCase() !== other.barangay.trim().toLowerCase() ||
      root.outageTypeId !== other.outageTypeId) return false
  const elapsed = Math.abs(Date.parse(root.createdAt) - Date.parse(other.createdAt))
  if (!Number.isFinite(elapsed) || elapsed > 3 * 3600000) return false
  const a = root.coordinates
  const b = other.coordinates
  return !a || !b || distanceMeters([a.latitude, a.longitude], [b.latitude, b.longitude]) <= 300
}

// Never merge by transitivity. Each candidate must match the selected root.
export function candidateGroups(reports) {
  const sorted = reports.filter(r => !r.masterReference && ['verified', 'pending'].includes(r.rawStatus))
    .sort((a, b) => Number(b.rawStatus === 'verified') - Number(a.rawStatus === 'verified') ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt))
  const groups = []
  for (const report of sorted) {
    const group = groups.find(rows => sameIncident(rows[0], report))
    if (group) group.push(report)
    else groups.push([report])
  }
  return groups.filter(group => group.length > 1)
}

export function manilaTime(iso) {
  if (!iso) return ''
  return new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16)
}

export function orderWindow(order) {
  return order?.starts_at ? manilaTime(order.starts_at).replace('T', ' ') + ' – ' +
    manilaTime(order.ends_at).replace('T', ' ') + ' PHT' : ''
}
