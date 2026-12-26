/** Pure metadata diffing helpers for the admin Audit Logs viewer and CSV exports. */

export function formatValue(v) {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export function computeFieldDiff(metadata, action) {
  if (!metadata || typeof metadata !== 'object') return []
  const oldObj = metadata.old && typeof metadata.old === 'object' ? metadata.old : {}
  const newObj = metadata.new && typeof metadata.new === 'object' ? metadata.new : {}

  const allKeys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).filter(
    (k) => k !== 'updated_at',
  )

  const diffs = []

  for (const key of allKeys) {
    const hasOld = key in oldObj
    const hasNew = key in newObj
    const oldVal = oldObj[key]
    const newVal = newObj[key]
    const isDifferent = JSON.stringify(oldVal) !== JSON.stringify(newVal)

    const normalizedAction = String(action || '').toLowerCase()
    if (normalizedAction === 'insert') {
      if (hasNew && newVal !== null && newVal !== '') {
        diffs.push({ key, oldVal: null, newVal, type: 'added' })
      }
    } else if (normalizedAction === 'delete') {
      if (hasOld) {
        diffs.push({ key, oldVal, newVal: null, type: 'removed' })
      }
    } else if (isDifferent) {
      diffs.push({
        key,
        oldVal: hasOld ? oldVal : null,
        newVal: hasNew ? newVal : null,
        type: 'modified',
      })
    }
  }

  return diffs
}

export function summarizeDiff(metadata, action) {
  if (!metadata || typeof metadata !== 'object') return 'Record processed.'
  const diffs = computeFieldDiff(metadata, action)

  if (diffs.length === 0) {
    const act = String(action || '').toLowerCase()
    if (act === 'insert') return 'New record created.'
    if (act === 'delete') return 'Record deleted.'
    return 'Record updated.'
  }

  const priorityKeys = [
    'status',
    'title',
    'role',
    'full_name',
    'email',
    'captain',
    'priority',
    'barangay',
    'date',
    'is_duplicate',
    'is_active',
  ]

  diffs.sort((a, b) => {
    const aPrio = priorityKeys.indexOf(a.key)
    const bPrio = priorityKeys.indexOf(b.key)
    if (aPrio !== -1 && bPrio !== -1) return aPrio - bPrio
    if (aPrio !== -1) return -1
    if (bPrio !== -1) return 1
    return a.key.localeCompare(b.key)
  })

  const topChanges = diffs.slice(0, 2).map((d) => {
    if (d.type === 'modified') {
      return `${d.key}: ${formatValue(d.oldVal)} → ${formatValue(d.newVal)}`
    }
    if (d.type === 'added') {
      return `${d.key}: ${formatValue(d.newVal)}`
    }
    return `${d.key}: deleted`
  })

  const remaining = diffs.length - 2
  if (remaining > 0) {
    topChanges.push(`+${remaining} more`)
  }

  return topChanges.join(' · ')
}
