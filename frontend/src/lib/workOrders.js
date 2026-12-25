import { supabase } from './supabase'
import { dispatchExternalAlertNotice, wakeAlertQueue } from './pushAlerts'

// Load only work attached to reports already visible through RLS.
export async function workDetails(rows, review = false) {
  const ids = rows.filter(r => Object.hasOwn(r, 'master_reference')).map(r => r.id)
  const details = {}
  if (!ids.length) return details
  for (let start = 0; start < ids.length; start += 80) {
    const batch = ids.slice(start, start + 80)
    const [orders, history, packets] = await Promise.all([
      supabase.from('job_orders').select('*').in('report_id', batch).order('order_number'),
      supabase.from('repair_updates').select('*').in('report_id', batch).order('created_at', { ascending: false }),
      supabase.from('dispatch_packets').select('*').in('report_id', batch),
    ])
    if (orders.error || history.error) throw orders.error || history.error
    for (const id of batch) {
      const jobs = orders.data.filter(j => j.report_id === id)
      const current = jobs.filter(j => j.state === 'assigned')
      details[id] = {
        orders: jobs,
        packet: packets.data?.find(packet => packet.report_id === id),
        teamIds: current.map(j => j.team_id).filter(Boolean),
        staffIds: current.map(j => j.staff_id).filter(Boolean),
        ...(current.length && {
          assignedTeamId: current.find(j => j.team_id)?.team_id ?? null,
          assignedStaffId: current.find(j => j.staff_id)?.staff_id ?? null,
        }),
        order: current[0] || jobs.find(j => j.state === 'completed'),
        updates: history.data.filter(u => u.report_id === id),
      }
    }
  }
  if (review) {
    const [{ data }, reviews] = await Promise.all([
      supabase.from('resident_verifications').select('user_id,status').order('submitted_at', { ascending: false }),
      supabase.from('resident_reviews').select('resident_id,flagged,reason').order('created_at', { ascending: false }),
    ])
    const latest = new Map()
    for (const entry of data || []) if (!latest.has(entry.user_id)) latest.set(entry.user_id, entry.status)
    for (const row of rows) {
      if (!details[row.id]) continue
      details[row.id].verification = latest.get(row.user_id)
      details[row.id].review = reviews.data?.find(review => review.resident_id === row.user_id)
      const ai = row.ai_metadata || row.photos?.[0]?.ai_verification
      details[row.id].forensicWarning = Boolean(ai && (ai.isWebOrStockImage || ai.promptInjectionDetected ||
        ai.isStale || ai.isWithinValencia === false || ai.isPowerRelated === false))
      details[row.id].needsReview = row.needs_review
      details[row.id].linkedRefs = rows.filter(r => r.master_reference === row.reference).map(r => r.reference)
    }
  }
  return details
}

export async function saveOrders(report, orders, t) {
  const { data, error } = await supabase.rpc('save_repair_orders', {
    p_reference: report.id, p_version: report.updatedAt, p_orders: orders,
  })
  if (error) throw error
  if (!report.isDemo) wakeAlertQueue()
  if (orders.length && !report.isDemo && !report.assignedTeamId && !report.assignedStaffId) {
    dispatchExternalAlertNotice({
      eventType: 'dispatch',
      barangay: report.barangay,
      reportReference: report.id,
      title: t('Response team dispatched'),
      body: report.id + ' · ' + report.barangay,
      recipientUserIds: [...new Set([data.user_id, data.assigned_staff_id, ...orders.map(o => o.staff_id)].filter(Boolean))],
    })
  }
}

export async function recordUpdate(client, reference, status, extra, uploaded) {
  const { data, error } = await client.rpc('record_repair_update', {
    p_reference: reference,
    p_order: extra.orderId,
    p_id: extra.updateId,
    p_finished: status === 'resolved',
    p_remarks: extra.staffRemarks || '',
    p_eta: extra.restorationEta || '',
    p_files: uploaded,
  })
  if (error) throw error
  if (!data.is_demo) wakeAlertQueue()
  return data
}
