import { getResilientUserId } from '../offlineSession'
import { requireSupabaseClient, supabase } from '../supabase'

export const EVIDENCE_BUCKET = 'report-evidence'
export const SIGNED_URL_TTL = 60 * 60
export const DUPLICATE_INCIDENT_RADIUS_METERS = 300

export const outageLabels = {
  'line-fault': 'Line Fault',
  'transformer-issue': 'Transformer Issue',
  'weather-disturbance': 'Weather Disturbance',
  'power-supply-interruption': 'Power Supply Interruption',
  'equipment-related': 'Equipment-related',
  'scheduled-maintenance': 'Scheduled Maintenance',
  unknown: 'Unknown',
  other: 'Other',
  // Legacy values kept for reports submitted before the type list changed.
  'no-power': 'No power',
  flickering: 'Flickering lights',
  'damaged-line': 'Damaged line or pole',
}

export const videoExtensions = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
}

export const priorityLabels = { low: 'Low', medium: 'Medium', high: 'High' }

export const reportPriorities = ['low', 'medium', 'high']

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

let lastKnownUserId = null

export function getLastKnownUserId() {
  return lastKnownUserId
}

export function setLastKnownUserId(uid) {
  lastKnownUserId = uid ?? null
}

/** Resolves the active user id using resilient offline session fallback. */
export async function currentUserId() {
  const client = requireSupabaseClient()
  const uid = await getResilientUserId(client, lastKnownUserId)
  if (uid) lastKnownUserId = uid
  return uid ?? null
}

export function isUuid(val) {
  return typeof val === 'string' && UUID_REGEX.test(val.trim())
}

export function validSubmittedIso(value) {
  if (!value) return null
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return null
  return new Date(parsed).toISOString()
}

export function photoPaths(rows) {
  return rows
    .flatMap((row) => (Array.isArray(row.photos) ? row.photos : []))
    .map((photo) => photo.path)
    .filter(Boolean)
}

export async function signedUrls(paths) {
  if (!supabase || paths.length === 0) return {}

  const { data, error } = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL)
  if (error) return {}

  return Object.fromEntries(
    (data ?? [])
      .filter((item) => item.path && item.signedUrl)
      .map((item) => [item.path, item.signedUrl]),
  )
}

function dataUrlToBlob(dataUrl, fallbackType = 'image/jpeg') {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null
  const comma = dataUrl.indexOf(',')
  if (comma === -1) return null
  const header = dataUrl.slice(5, comma)
  const mimeMatch = header.match(/^([^;]+)/)
  const mime = mimeMatch?.[1] || fallbackType
  const payload = dataUrl.slice(comma + 1)
  const isBase64 = header.includes(';base64')
  const bytesString = isBase64 ? atob(payload) : decodeURIComponent(payload)
  const bytes = new Uint8Array(bytesString.length)
  for (let i = 0; i < bytesString.length; i += 1) {
    bytes[i] = bytesString.charCodeAt(i)
  }
  return new Blob([bytes], { type: mime })
}

/** Uploads resident or staff evidence files to private Storage and cleans up on error. */
export async function uploadEvidence(userId, photos, operationId) {
  const uploaded = []

  try {
    for (const photo of photos) {
      const isVideo = photo.type?.startsWith('video/')
      const contentType = photo.type || 'image/jpeg'
      const extension = isVideo ? (videoExtensions[contentType] ?? 'mp4') : 'jpg'
      const fileId = operationId ? `${operationId}-${uploaded.length}` : crypto.randomUUID()
      const path = `${userId}/${fileId}.${extension}`
      const blob =
        photo.file ??
        photo.blob ??
        dataUrlToBlob(photo.dataUrl, contentType) ??
        (await (await fetch(photo.dataUrl)).blob())
      const { error } = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .upload(path, blob, { contentType })

      if (error && !(operationId && (String(error.statusCode) === '409' || error.error === 'Duplicate'))) {
        throw error
      }
      uploaded.push({ path, label: photo.label, kind: isVideo ? 'video' : 'image' })
    }

    return uploaded
  } catch (error) {
    if (!operationId && uploaded.length > 0) {
      await supabase.storage.from(EVIDENCE_BUCKET).remove(uploaded.map((photo) => photo.path))
    }
    throw error
  }
}
