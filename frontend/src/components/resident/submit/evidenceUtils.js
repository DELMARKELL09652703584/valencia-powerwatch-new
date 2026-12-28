/** Constants and file-classification helpers for resident outage submission. */
import { VALENCIA_CENTER } from '../../../lib/geo'

export const DEFAULT_PIN = { lat: VALENCIA_CENTER[0], lng: VALENCIA_CENTER[1] }

export const outageTypes = [
  { id: 'line-fault', label: 'Line Fault' },
  { id: 'transformer-issue', label: 'Transformer Issue' },
  { id: 'weather-disturbance', label: 'Weather Disturbance' },
  { id: 'power-supply-interruption', label: 'Power Supply Interruption' },
  { id: 'equipment-related', label: 'Equipment-related' },
  { id: 'scheduled-maintenance', label: 'Scheduled Maintenance' },
  { id: 'unknown', label: 'Unknown' },
  { id: 'other', label: 'Other' },
]

export const MAX_VIDEO_BYTES = 25 * 1024 * 1024
export const MAX_INLINE_AI_VIDEO_BYTES = 14 * 1024 * 1024

const VIDEO_EXT_MIME = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  mpeg: 'video/mpeg',
  mpg: 'video/mpg',
  avi: 'video/avi',
}

/** Classifies an uploaded evidence File as an image or video with a normalized MIME type. */
export function classifyEvidenceFile(file) {
  if (file.type?.startsWith('image/')) return { kind: 'image', mimeType: file.type }
  if (file.type?.startsWith('video/')) return { kind: 'video', mimeType: file.type }

  const ext = file.name?.split('.').pop()?.toLowerCase() || ''
  if (VIDEO_EXT_MIME[ext]) return { kind: 'video', mimeType: VIDEO_EXT_MIME[ext] }
  if (['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext)) {
    return { kind: 'image', mimeType: `image/${ext === 'jpg' ? 'jpeg' : ext}` }
  }
  return null
}

/** Formats a Date instance into an HTML datetime-local input string in local time. */
export function toDateTimeLocalValue(date = new Date()) {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16)
}
