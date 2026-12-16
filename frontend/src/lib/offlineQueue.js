import { formatErrorMessage } from './errors.js'
import { getReportStageMeta } from './reportStages.js'

export const OFFLINE_DB_NAME = 'valencia-powerwatch-offline'
export const OFFLINE_DB_VERSION = 1
export const OUTBOX_STORE = 'outbox'
export const CACHE_STORE = 'portal_cache'
export const OFFLINE_QUEUE_EVENT = 'pw:offline-queue-updated'
export const OFFLINE_SYNC_COMPLETE_EVENT = 'pw:offline-sync-complete'

const NETWORK_ERROR_PATTERNS = [
  /failed to fetch/i,
  /networkerror/i,
  /network request failed/i,
  /load failed/i,
  /err_internet_disconnected/i,
  /err_network_changed/i,
  /err_name_not_resolved/i,
  /err_connection/i,
  /fetch failed/i,
  /\boffline\b/i,
  /timeout/i,
  /timed out/i,
  /service(?: temporarily)? unavailable/i,
  /temporarily unavailable/i,
  /bad gateway/i,
  /gateway time-?out/i,
  /internal server error/i,
]

const NON_RETRYABLE_DOMAIN_PATTERNS = [
  /already_reported/i,
  /already reported/i,
  /\bPGRST/i,
  /\b23505\b/,
  /\b42501\b/,
  /permission denied/i,
  /not assigned to you/i,
  /only active staff/i,
  /active verified reports/i,
  /sign in/i,
  /not configured/i,
]

export function isOnlineStatus() {
  if (typeof navigator === 'undefined') return true
  return navigator.onLine !== false
}

export function isOfflineNetworkError(error) {
  if (!isOnlineStatus()) return true
  if (!error) return false

  const raw = typeof error === 'string' ? error : String(error.message ?? error.details ?? '')
  const code = typeof error === 'object' && error !== null ? String(error.code ?? '') : ''
  const status = typeof error === 'object' && error !== null ? Number(error.status ?? error.statusCode ?? NaN) : NaN

  if (NON_RETRYABLE_DOMAIN_PATTERNS.some((pattern) => pattern.test(raw) || pattern.test(code))) {
    return false
  }

  if (status === 0 || (Number.isFinite(status) && status >= 500 && status <= 599)) {
    return true
  }

  if (error?.name === 'TypeError' && /fetch|network/i.test(raw)) return true
  return NETWORK_ERROR_PATTERNS.some((pattern) => pattern.test(raw))
}

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function buildOfflineReference() {
  const token = createId().replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase()
  return `OFFLINE-${token}`
}

function serializeAttachment(photo) {
  if (!photo) return null
  if (typeof Blob !== 'undefined' && photo instanceof Blob) {
    return {
      id: createId(),
      label: photo.name || 'Attachment',
      type: photo.type || 'image/jpeg',
      kind: photo.type?.startsWith('video/') ? 'video' : 'image',
      blob: photo,
      dataUrl: null,
    }
  }

  const inferredType = photo.type || ''
  const isVideo = photo.kind === 'video' || inferredType.startsWith('video/')
  const dataUrl = typeof photo.dataUrl === 'string' ? photo.dataUrl : null
  const rawBlob =
    typeof Blob !== 'undefined' && photo.file instanceof Blob
      ? photo.file
      : typeof Blob !== 'undefined' && photo.blob instanceof Blob
        ? photo.blob
        : typeof Blob !== 'undefined' && photo.sourceFile instanceof Blob
          ? photo.sourceFile
          : null

  // Compressed images already carry normalized JPEG dataUrl matching uploadEvidence (.jpg);
  // keep binary Blob only when needed (videos or image items lacking dataUrl).
  const blob = !isVideo && dataUrl ? null : rawBlob

  return {
    id: photo.id || createId(),
    label: photo.label || 'Attachment',
    type: inferredType || blob?.type || 'image/jpeg',
    kind: photo.kind || (isVideo ? 'video' : 'image'),
    blob,
    dataUrl,
  }
}

export function serializePhotos(photos = []) {
  return (Array.isArray(photos) ? photos : []).map(serializeAttachment).filter(Boolean)
}

export function deserializePhotos(photos = []) {
  return (Array.isArray(photos) ? photos : []).map((photo) => {
    const file = photo.blob ?? photo.file ?? null
    return {
      ...photo,
      file,
      previewUrl: photo.dataUrl ?? null,
    }
  })
}

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'))
  })
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'))
  })
}

export function createOfflineStorage({ useMemory = typeof indexedDB === 'undefined' } = {}) {
  const memoryOutbox = new Map()
  const memoryCache = new Map()
  let dbPromise = null

  async function openDb() {
    if (useMemory || typeof indexedDB === 'undefined') return null
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(OUTBOX_STORE)) {
            const store = db.createObjectStore(OUTBOX_STORE, { keyPath: 'id' })
            store.createIndex('createdAt', 'createdAt', { unique: false })
            store.createIndex('userId', 'userId', { unique: false })
          }
          if (!db.objectStoreNames.contains(CACHE_STORE)) {
            db.createObjectStore(CACHE_STORE, { keyPath: 'key' })
          }
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            db.close()
            dbPromise = null
          }
          resolve(db)
        }
        request.onerror = () => {
          dbPromise = null
          reject(request.error || new Error('Could not open offline database.'))
        }
      })
    }
    return dbPromise
  }

  return {
    async listOutbox(userId = null) {
      const db = await openDb()
      if (!db) {
        return Array.from(memoryOutbox.values())
          .filter((item) => !userId || item.userId === userId)
          .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      }

      const tx = db.transaction(OUTBOX_STORE, 'readonly')
      const rows = await requestToPromise(tx.objectStore(OUTBOX_STORE).getAll())
      return (rows ?? [])
        .filter((item) => !userId || item.userId === userId)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    },

    async putOutbox(item) {
      const db = await openDb()
      if (!db) {
        memoryOutbox.set(item.id, item)
        return item
      }

      const tx = db.transaction(OUTBOX_STORE, 'readwrite')
      tx.objectStore(OUTBOX_STORE).put(item)
      await transactionDone(tx)
      return item
    },

    async deleteOutbox(id) {
      const db = await openDb()
      if (!db) {
        memoryOutbox.delete(id)
        return
      }

      const tx = db.transaction(OUTBOX_STORE, 'readwrite')
      tx.objectStore(OUTBOX_STORE).delete(id)
      await transactionDone(tx)
    },

    async getCache(key) {
      const db = await openDb()
      if (!db) return memoryCache.get(key)?.value ?? null

      const tx = db.transaction(CACHE_STORE, 'readonly')
      const entry = await requestToPromise(tx.objectStore(CACHE_STORE).get(key))
      return entry?.value ?? null
    },

    async setCache(key, value) {
      const entry = { key, value, updatedAt: new Date().toISOString() }
      const db = await openDb()
      if (!db) {
        memoryCache.set(key, entry)
        return
      }

      const tx = db.transaction(CACHE_STORE, 'readwrite')
      tx.objectStore(CACHE_STORE).put(entry)
      await transactionDone(tx)
    },
  }
}

const defaultStorage = createOfflineStorage()

let activeSyncPromise = null
let activeUserId = null
let snapshot = {
  isOnline: isOnlineStatus(),
  isSyncing: false,
  items: [],
  pendingCount: 0,
  syncingCount: 0,
  failedCount: 0,
  lastSyncedCount: 0,
  lastSyncedAt: null,
  lastSyncedReferences: [],
}

const listeners = new Set()

function buildSnapshot(items = snapshot.items, extras = {}) {
  const safeItems = Array.isArray(items) ? items : []
  const pendingCount = safeItems.filter((item) => item.status === 'pending' || item.status === 'syncing').length
  const syncingCount = safeItems.filter((item) => item.status === 'syncing').length
  const failedCount = safeItems.filter((item) => item.status === 'failed').length

  return {
    ...snapshot,
    isOnline: isOnlineStatus(),
    items: safeItems,
    pendingCount,
    syncingCount,
    failedCount,
    ...extras,
  }
}

function snapshotSignature(state) {
  return JSON.stringify({
    isOnline: state.isOnline,
    isSyncing: state.isSyncing,
    pendingCount: state.pendingCount,
    syncingCount: state.syncingCount,
    failedCount: state.failedCount,
    lastSyncedCount: state.lastSyncedCount,
    lastSyncedAt: state.lastSyncedAt,
    items: (state.items ?? []).map((item) => [item.id, item.status, item.lastError || '']),
  })
}

function updateSnapshot(items, extras = {}) {
  const next = buildSnapshot(items, extras)
  if (snapshotSignature(snapshot) === snapshotSignature(next)) {
    return snapshot
  }
  snapshot = next
  listeners.forEach((listener) => listener())
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: snapshot }))
  }
  return snapshot
}

export function getOfflineQueueState() {
  return snapshot
}

export function subscribeToOfflineQueue(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function getOutboxItems(userId = activeUserId, storage = defaultStorage) {
  if (!userId) return []
  return storage.listOutbox(userId)
}

export async function refreshOfflineQueueSnapshot(userId = activeUserId, storage = defaultStorage) {
  if (userId !== undefined) activeUserId = userId
  if (!userId) {
    return updateSnapshot([], { isSyncing: false })
  }
  const items = await storage.listOutbox(userId)
  return updateSnapshot(items)
}

export function setOfflineQueueActiveUser(userId) {
  activeUserId = userId || null
  return refreshOfflineQueueSnapshot(activeUserId)
}

export async function enqueueOfflineAction(
  { userId, kind, payload },
  storage = defaultStorage,
) {
  if (!userId) throw new Error('You need to sign in before saving offline.')
  activeUserId = userId

  const existing = await storage.listOutbox(userId)
  const existingArrival =
    kind === 'staff_arrival'
      ? existing.find((item) => item.kind === 'staff_arrival' && item.payload?.reportId === payload?.reportId && item.status !== 'failed')
      : null

  const serializedPayload = {
    ...payload,
    ...(payload?.photos ? { photos: serializePhotos(payload.photos) } : {}),
    ...(payload?.resolutionFiles ? { resolutionFiles: serializePhotos(payload.resolutionFiles) } : {}),
  }

  const queueId = existingArrival?.id ?? payload?.clientSubmissionId ?? createId()
  const item = {
    id: queueId,
    userId,
    kind,
    offlineReference: existingArrival?.offlineReference ?? (kind === 'resident_report' ? buildOfflineReference() : null),
    payload: {
      ...serializedPayload,
      ...(kind === 'resident_report'
        ? {
            clientSubmissionId: payload?.clientSubmissionId || queueId,
            submittedAt: payload?.submittedAt || existingArrival?.createdAt || new Date().toISOString(),
            submittedOffline: true,
          }
        : {}),
    },
    status: 'pending',
    attempts: existingArrival?.attempts ?? 0,
    lastError: '',
    createdAt: existingArrival?.createdAt ?? payload?.submittedAt ?? new Date().toISOString(),
  }

  await storage.putOutbox(item)
  await refreshOfflineQueueSnapshot(userId, storage)
  return item
}

export async function dismissOutboxItem(id, { userId = activeUserId, storage = defaultStorage } = {}) {
  await storage.deleteOutbox(id)
  return refreshOfflineQueueSnapshot(userId, storage)
}

function formatOfflineFailure(error) {
  if (error?.code === 'ALREADY_REPORTED') {
    return error.existingReference
      ? `You already reported this incident (${error.existingReference}). Duplicate submissions are not allowed.`
      : 'You already reported this incident. Duplicate submissions are not allowed.'
  }
  return formatErrorMessage(error, 'This offline update could not be synced.')
}

async function runSingleOutboxItem(item, executors) {
  if (item.kind === 'resident_report') {
    const photos = deserializePhotos(item.payload?.photos)
    return executors.addReport({ ...item.payload, photos })
  }
  if (item.kind === 'staff_arrival') {
    return executors.confirmArrivalCoords(item.payload)
  }
  if (item.kind === 'staff_status_update') {
    const resolutionFiles = deserializePhotos(item.payload?.resolutionFiles)
    return executors.updateReportStatus(
      item.payload.reference,
      item.payload.status,
      item.payload.assignedStaffId,
      resolutionFiles,
      item.payload.extra ?? {},
    )
  }
  throw new Error(`Unsupported offline action: ${item.kind}`)
}

export function clearRecentlySyncedBanner() {
  updateSnapshot(snapshot.items, { lastSyncedCount: 0, lastSyncedReferences: [] })
}

export async function syncOfflineOutbox({
  userId = activeUserId,
  executors,
  storage = defaultStorage,
  includeFailed = false,
  isOnline = isOnlineStatus,
} = {}) {
  if (!userId || !executors) return { syncedCount: 0, failedCount: 0, remainingCount: 0, syncedItems: [] }
  if (!isOnline()) {
    await refreshOfflineQueueSnapshot(userId, storage)
    return { syncedCount: 0, failedCount: snapshot.failedCount, remainingCount: snapshot.pendingCount, syncedItems: [] }
  }

  if (activeSyncPromise) return activeSyncPromise

  activeSyncPromise = (async () => {
    activeUserId = userId
    const queue = await storage.listOutbox(userId)
    const eligible = queue.filter((item) => item.status === 'pending' || (includeFailed && item.status === 'failed'))

    if (eligible.length === 0) {
      await refreshOfflineQueueSnapshot(userId, storage)
      return { syncedCount: 0, failedCount: snapshot.failedCount, remainingCount: snapshot.pendingCount, syncedItems: [] }
    }

    updateSnapshot(queue, { isSyncing: true })

    let syncedCount = 0
    let failedCount = 0
    const syncedItems = []

    for (const item of eligible) {
      if (!isOnline()) break

      await storage.putOutbox({ ...item, status: 'syncing', lastError: '' })
      await refreshOfflineQueueSnapshot(userId, storage)

      try {
        const result = await runSingleOutboxItem(item, executors)
        await storage.deleteOutbox(item.id)
        syncedCount += 1
        syncedItems.push({
          kind: item.kind,
          offlineReference: item.offlineReference || item.payload?.reportId || item.payload?.reference || null,
          reference: result?.id || item.payload?.reportId || item.payload?.reference || null,
          barangay: result?.barangay || item.payload?.barangay || '',
        })
      } catch (error) {
        if (!isOnline() || isOfflineNetworkError(error)) {
          await storage.putOutbox({
            ...item,
            status: 'pending',
            attempts: (item.attempts ?? 0) + 1,
            lastError: 'Waiting for connection.',
          })
          break
        }

        failedCount += 1
        await storage.putOutbox({
          ...item,
          status: 'failed',
          attempts: (item.attempts ?? 0) + 1,
          lastError: formatOfflineFailure(error),
        })
      }
    }

    const updatedItems = await storage.listOutbox(userId)
    const residentSyncedRefs = syncedItems.filter((entry) => entry.kind === 'resident_report')
    updateSnapshot(updatedItems, {
      isSyncing: false,
      lastSyncedCount: syncedCount > 0 ? syncedCount : snapshot.lastSyncedCount,
      lastSyncedAt: syncedCount > 0 ? new Date().toISOString() : snapshot.lastSyncedAt,
      lastSyncedReferences:
        syncedCount > 0
          ? residentSyncedRefs
          : snapshot.lastSyncedReferences,
    })

    if (syncedCount > 0 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_COMPLETE_EVENT, { detail: { syncedCount, userId, syncedItems } }))
      window.dispatchEvent(new CustomEvent('pw:notifications-updated'))
    }

    return {
      syncedCount,
      failedCount,
      remainingCount: updatedItems.filter((item) => item.status === 'pending').length,
      syncedItems,
    }
  })()

  try {
    return await activeSyncPromise
  } finally {
    activeSyncPromise = null
  }
}

export async function readCachedPortalItems(cacheKey, storage = defaultStorage) {
  if (!cacheKey) return null
  try {
    return await storage.getCache(cacheKey)
  } catch {
    return null
  }
}

export async function writeCachedPortalItems(cacheKey, items, storage = defaultStorage) {
  if (!cacheKey) return
  try {
    await storage.setCache(cacheKey, Array.isArray(items) ? items : [])
  } catch {
    // Cache writes are best-effort and must never interrupt live workflows.
  }
}

export function toOfflinePendingReport(item) {
  const payload = item?.payload ?? {}
  const createdAt = payload.submittedAt || item?.createdAt || new Date().toISOString()
  const meta = getReportStageMeta('submitted')

  return {
    id: item.offlineReference || item.id,
    title: payload.title || `${payload.outageType || 'Power interruption'} in Brgy. ${payload.barangay || ''}`.trim(),
    location: payload.location || (payload.barangay ? `Brgy. ${payload.barangay}` : 'Valencia City'),
    date: new Date(createdAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    createdAt,
    updatedAt: createdAt,
    resolvedAt: null,
    staffArrivedAt: null,
    staffRemarks: '',
    restorationEta: '',
    isDuplicate: false,
    isDemo: false,
    rawStatus: 'pending',
    stage: 'submitted',
    status: meta.label,
    tone: 'submitted',
    progress: meta.progress,
    statusSummary: meta.summary,
    outageType: payload.outageType || 'Power interruption',
    priority: payload.priority || 'medium',
    startedTime: payload.startedTime || '',
    notes: payload.notes || '',
    barangay: payload.barangay || '',
    landmark: payload.landmark || '',
    pinnedLocation: payload.pinnedLocation || '',
    pin: payload.pin || { x: 50, y: 50 },
    pinSource: payload.pinSource || 'manual',
    coordinates: payload.coordinates ?? null,
    photos: deserializePhotos(payload.photos).map((photo) => ({
      id: photo.id,
      url: photo.dataUrl || '',
      dataUrl: photo.dataUrl || '',
      label: photo.label || 'Attachment',
      kind: photo.kind || 'image',
    })),
    isOfflinePending: true,
    offlineQueueId: item.id,
    offlineStatus: item.status,
    offlineError: item.lastError || '',
  }
}

export function mergeStaffOfflineState(reports = [], outboxItems = []) {
  const byReport = new Map()
  for (const item of outboxItems) {
    if (item.status === 'failed') continue
    const ref = item.kind === 'staff_arrival' ? item.payload?.reportId : item.payload?.reference
    if (!ref) continue
    if (!byReport.has(ref)) byReport.set(ref, [])
    byReport.get(ref).push(item)
  }

  return reports.map((report) => {
    const queued = byReport.get(report.id)
    if (!queued?.length) return report

    let next = { ...report, hasPendingOfflineSync: true }
    for (const item of queued) {
      if (item.kind === 'staff_arrival') {
        const meta = getReportStageMeta('arrived')
        next = {
          ...next,
          staffArrivedAt: item.payload?.capturedAt || item.createdAt,
          stage: 'arrived',
          tone: 'arrived',
          status: meta.label,
          progress: meta.progress,
        }
      } else if (item.kind === 'staff_status_update') {
        const targetStage = item.payload?.status === 'resolved' ? 'resolved' : next.stage
        const meta = getReportStageMeta(targetStage)
        next = {
          ...next,
          rawStatus: item.payload?.status ?? next.rawStatus,
          stage: targetStage,
          tone: targetStage,
          status: meta.label,
          progress: meta.progress,
          staffRemarks: item.payload?.extra?.staffRemarks ?? next.staffRemarks,
          restorationEta: item.payload?.extra?.restorationEta ?? next.restorationEta,
        }
      }
    }
    return next
  })
}
