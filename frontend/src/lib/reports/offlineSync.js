import { submitArrivalCoords, validateArrivalPosition } from '../arrival'
import {
  enqueueOfflineAction,
  getOutboxItems,
  isOfflineNetworkError,
  isOnlineStatus,
  refreshOfflineQueueSnapshot,
  setOfflineQueueActiveUser,
  syncOfflineOutbox,
  toOfflinePendingReport,
} from '../offlineQueue'
import { ensureOnlineSessionForSync, getResilientUserId } from '../offlineSession'
import { wakeAlertQueue } from '../pushAlerts'
import { requireSupabaseClient, supabase } from '../supabase'
import {
  currentUserId,
  getLastKnownUserId,
  setLastKnownUserId,
  validSubmittedIso,
} from './constants'
import { addReport, stopStaffLiveSharing, updateReportStatus } from './mutations'

async function confirmAndNotify(client, reference, coords) {
  const arrival = await submitArrivalCoords(client, reference, coords)
  wakeAlertQueue()
  return arrival
}

function getOfflineExecutors() {
  return {
    addReport,
    confirmArrivalCoords: (payload) =>
      confirmAndNotify(requireSupabaseClient(), payload.reportId, payload.coords),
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
  const activeClient = client || requireSupabaseClient()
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

export async function updateReportStatusOrQueue(
  reference,
  status,
  assignedStaffId,
  resolutionFiles = [],
  extra = {},
) {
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
  const hasEligible = queued.some(
    (item) => item.status === 'pending' || (includeFailed && item.status === 'failed'),
  )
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
        const pendingCount = queued.filter(
          (item) => item.status === 'pending' || item.status === 'syncing',
        ).length
        return {
          syncedCount: 0,
          failedCount: 0,
          remainingCount: pendingCount,
          retryNeeded: pendingCount > 0,
        }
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

/** Attaches online/visibility/auth listeners to flush IndexedDB offline actions automatically. */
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
    const delayMs = Math.min(60000, 5000 * 2 ** Math.min(retryAttempt, 3))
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
    getResilientUserId(client, getLastKnownUserId())
      .then((uid) => {
        if (disposed) return
        if (uid) setLastKnownUserId(uid)
        return setOfflineQueueActiveUser(uid).then(() => {
          if (uid && isOnlineStatus()) flush()
        })
      })
      .catch(() => {})

    const { data } = client.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null
      if (event === 'SIGNED_OUT') {
        setLastKnownUserId(null)
        clearRetryTimer()
        setOfflineQueueActiveUser(null)
        return
      }
      if (uid) {
        setLastKnownUserId(uid)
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
