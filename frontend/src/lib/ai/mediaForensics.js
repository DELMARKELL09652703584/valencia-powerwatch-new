/**
 * Binary JPEG EXIF provenance parser, Valencia City geofence guard,
 * image resizing/compression, and HTML5 video keyframe extraction for evidence AI.
 */

/**
 * Geographic bounding box for Valencia City, Bukidnon, Philippines.
 * Latitude: 7.70° N to 8.10° N | Longitude: 124.95° E to 125.30° E
 */
export const VALENCIA_BOUNDS = {
  minLat: 7.70,
  maxLat: 8.10,
  minLng: 124.95,
  maxLng: 125.30,
}

export const MAX_INLINE_VIDEO_BYTES = 14 * 1024 * 1024 // ~18.7 MB Base64, safely inside Gemini inline limits
export const MAX_TOTAL_INLINE_BYTES = 14 * 1024 * 1024
export const VIDEO_KEYFRAME_COUNT = 5
const VIDEO_DECODE_TIMEOUT_MS = 12000
const VIDEO_SEEK_TIMEOUT_MS = 1800

const GEMINI_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/mpeg',
  'video/mov',
  'video/quicktime',
  'video/webm',
  'video/avi',
  'video/x-flv',
  'video/mpg',
  'video/wmv',
  'video/3gpp',
])

const VIDEO_MIME_ALIASES = {
  'video/x-m4v': 'video/mp4',
  'video/x-msvideo': 'video/avi',
  'video/x-ms-wmv': 'video/wmv',
  'video/3gpp2': 'video/3gpp',
}

const VIDEO_EXT_TO_MIME = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  qt: 'video/quicktime',
  webm: 'video/webm',
  mpeg: 'video/mpeg',
  mpg: 'video/mpg',
  avi: 'video/avi',
  flv: 'video/x-flv',
  wmv: 'video/wmv',
  '3gp': 'video/3gpp',
  '3g2': 'video/3gpp',
}

/** Returns true/false if coordinates fall inside Valencia City, or null when missing/invalid. */
export function isWithinValenciaCity(lat, lng) {
  if (lat == null || lng == null) return null
  const numLat = Number(lat)
  const numLng = Number(lng)
  if (Number.isNaN(numLat) || Number.isNaN(numLng)) return null
  return (
    numLat >= VALENCIA_BOUNDS.minLat &&
    numLat <= VALENCIA_BOUNDS.maxLat &&
    numLng >= VALENCIA_BOUNDS.minLng &&
    numLng <= VALENCIA_BOUNDS.maxLng
  )
}

function emptyExifResult(isWebOrStockImage = false) {
  return {
    hasCameraMetadata: false,
    make: null,
    model: null,
    dateTimeOriginal: null,
    latitude: null,
    longitude: null,
    isWebOrStockImage,
    isStale: false,
    ageHours: 0,
    isWithinValencia: null,
  }
}

/**
 * Extract EXIF metadata (camera make/model, original shutter date/time, and GPS geotags)
 * from JPEG files using binary buffer parsing without external dependencies.
 */
export async function extractExifData(file) {
  if (!file || !(file instanceof File) || (!file.type.includes('jpeg') && !file.type.includes('jpg'))) {
    return emptyExifResult(false)
  }

  try {
    const slice = await file.slice(0, 131072).arrayBuffer() // Read first 128 KB
    const view = new DataView(slice)

    if (view.getUint16(0, false) !== 0xffd8) {
      return { hasCameraMetadata: false }
    }

    let offset = 2
    const length = view.byteLength

    while (offset < length - 4) {
      const marker = view.getUint16(offset, false)
      offset += 2

      if (marker === 0xffe1) {
        const app1Length = view.getUint16(offset, false)
        offset += 2

        if (
          view.getUint32(offset, false) === 0x45786966 &&
          view.getUint16(offset + 4, false) === 0x0000
        ) {
          return parseTiffHeader(view, offset + 6, app1Length - 8)
        }
        offset += app1Length - 2
      } else if ((marker & 0xff00) === 0xff00 && marker !== 0xff00) {
        const markerLength = view.getUint16(offset, false)
        offset += markerLength
      } else {
        break
      }
    }
  } catch {
    // Graceful fallback on malformed JPEG headers
  }

  return emptyExifResult(true)
}

function parseTiffHeader(view, tiffStart, maxLen) {
  const byteOrder = view.getUint16(tiffStart, false)
  const isLittleEndian = byteOrder === 0x4949 // 'II'

  if (view.getUint16(tiffStart + 2, isLittleEndian) !== 0x002a) {
    return emptyExifResult(true)
  }

  const ifd0Offset = view.getUint32(tiffStart + 4, isLittleEndian)
  if (ifd0Offset < 8 || ifd0Offset > maxLen) {
    return emptyExifResult(true)
  }

  const result = emptyExifResult(false)

  try {
    let currentOffset = tiffStart + ifd0Offset
    const entriesCount = view.getUint16(currentOffset, isLittleEndian)
    currentOffset += 2

    let exifSubIfdOffset = 0
    let gpsIfdOffset = 0

    for (let i = 0; i < entriesCount; i++) {
      const entryPos = currentOffset + i * 12
      if (entryPos + 12 > view.byteLength) break

      const tag = view.getUint16(entryPos, isLittleEndian)
      const count = view.getUint32(entryPos + 4, isLittleEndian)
      const valueOffset = view.getUint32(entryPos + 8, isLittleEndian)

      if (tag === 0x010f) {
        result.make = readAscii(view, tiffStart, valueOffset, count)
        result.hasCameraMetadata = true
      } else if (tag === 0x0110) {
        result.model = readAscii(view, tiffStart, valueOffset, count)
        result.hasCameraMetadata = true
      } else if (tag === 0x8769) {
        exifSubIfdOffset = valueOffset
      } else if (tag === 0x8825) {
        gpsIfdOffset = valueOffset
      }
    }

    if (exifSubIfdOffset > 0 && tiffStart + exifSubIfdOffset < view.byteLength) {
      const subOffset = tiffStart + exifSubIfdOffset
      const subCount = view.getUint16(subOffset, isLittleEndian)
      for (let j = 0; j < subCount; j++) {
        const subEntryPos = subOffset + 2 + j * 12
        if (subEntryPos + 12 > view.byteLength) break
        const tag = view.getUint16(subEntryPos, isLittleEndian)
        if (tag === 0x9003) {
          const count = view.getUint32(subEntryPos + 4, isLittleEndian)
          const valOff = view.getUint32(subEntryPos + 8, isLittleEndian)
          const rawDate = readAscii(view, tiffStart, valOff, count)
          if (rawDate) {
            const parts = rawDate.split(' ')
            if (parts.length === 2) {
              const datePart = parts[0].replace(/:/g, '-')
              result.dateTimeOriginal = `${datePart}T${parts[1].slice(0, 5)}`
            }
          }
        }
      }
    }

    if (gpsIfdOffset > 0 && tiffStart + gpsIfdOffset < view.byteLength) {
      const gpsPos = tiffStart + gpsIfdOffset
      const gpsCount = view.getUint16(gpsPos, isLittleEndian)
      let latRef = 'N'
      let lonRef = 'E'
      let latVal = null
      let lonVal = null

      for (let k = 0; k < gpsCount; k++) {
        const gEntry = gpsPos + 2 + k * 12
        if (gEntry + 12 > view.byteLength) break
        const tag = view.getUint16(gEntry, isLittleEndian)
        const valOff = view.getUint32(gEntry + 8, isLittleEndian)

        if (tag === 0x0001) latRef = String.fromCharCode(view.getUint8(gEntry + 8))
        if (tag === 0x0003) lonRef = String.fromCharCode(view.getUint8(gEntry + 8))
        if (tag === 0x0002) latVal = readGpsCoords(view, tiffStart + valOff, isLittleEndian)
        if (tag === 0x0004) lonVal = readGpsCoords(view, tiffStart + valOff, isLittleEndian)
      }

      if (latVal && lonVal) {
        result.latitude = (latRef === 'S' ? -1 : 1) * latVal
        result.longitude = (lonRef === 'W' ? -1 : 1) * lonVal
      }
    }
  } catch {
    // Ignore parsing errors
  }

  result.isWebOrStockImage = !result.hasCameraMetadata

  if (result.dateTimeOriginal) {
    const captureTime = new Date(result.dateTimeOriginal).getTime()
    if (!Number.isNaN(captureTime)) {
      const diffHours = (Date.now() - captureTime) / (1000 * 60 * 60)
      result.ageHours = Math.round(diffHours * 10) / 10
      result.isStale = diffHours > 24
    }
  }

  if (result.latitude != null && result.longitude != null) {
    result.isWithinValencia = isWithinValenciaCity(result.latitude, result.longitude)
  }

  return result
}

function readAscii(view, tiffStart, offset, count) {
  if (count <= 0 || tiffStart + offset + count > view.byteLength) return null
  let str = ''
  for (let i = 0; i < count - 1; i++) {
    const code = view.getUint8(tiffStart + offset + i)
    if (code === 0) break
    str += String.fromCharCode(code)
  }
  return str.trim() || null
}

function readGpsCoords(view, offset, isLittleEndian) {
  if (offset + 24 > view.byteLength) return null
  const dNum = view.getUint32(offset, isLittleEndian)
  const dDen = view.getUint32(offset + 4, isLittleEndian)
  const mNum = view.getUint32(offset + 8, isLittleEndian)
  const mDen = view.getUint32(offset + 12, isLittleEndian)
  const sNum = view.getUint32(offset + 16, isLittleEndian)
  const sDen = view.getUint32(offset + 20, isLittleEndian)

  const deg = dDen ? dNum / dDen : 0
  const min = mDen ? mNum / mDen : 0
  const sec = sDen ? sNum / sDen : 0

  return deg + min / 60 + sec / 3600
}

function normalizeVideoMimeType(rawType = '', fileName = '') {
  const baseType = rawType.split(';')[0].trim().toLowerCase()
  const mapped = VIDEO_MIME_ALIASES[baseType] || baseType
  if (GEMINI_VIDEO_MIME_TYPES.has(mapped)) return mapped

  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  return VIDEO_EXT_TO_MIME[ext] ?? null
}

function readBlobAsBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      const commaIndex = dataUrl.indexOf(',')
      if (commaIndex === -1) {
        reject(new Error('Could not encode media file.'))
        return
      }
      resolve(dataUrl.slice(commaIndex + 1))
    }
    reader.onerror = () => reject(new Error('Could not read media file.'))
    reader.readAsDataURL(blob)
  })
}

function buildKeyframeFractions(count) {
  if (count <= 1) return [0.5]
  return Array.from({ length: count }, (_, index) => (index + 1) / (count + 1))
}

function seekToTime(video, time, duration) {
  return new Promise((resolve) => {
    const clamped = duration <= 0.2 ? 0 : Math.max(0.05, Math.min(time, duration - 0.05))
    if (Math.abs(video.currentTime - clamped) < 0.02 && video.readyState >= 2) {
      resolve(true)
      return
    }

    let timerId = null
    const done = (ok) => {
      if (timerId) clearTimeout(timerId)
      video.removeEventListener('seeked', onSeeked)
      video.removeEventListener('error', onError)
      resolve(ok)
    }
    const onSeeked = () => done(true)
    const onError = () => done(false)

    timerId = setTimeout(() => done(false), VIDEO_SEEK_TIMEOUT_MS)
    video.addEventListener('seeked', onSeeked)
    video.addEventListener('error', onError)
    video.currentTime = clamped
  })
}

/**
 * Extracts representative snapshot frames from a video file using an offscreen
 * HTML5 video and canvas (used for clips >14 MB or as fallback).
 */
export async function extractVideoKeyframes(videoFile, count = VIDEO_KEYFRAME_COUNT) {
  if (!videoFile || typeof document === 'undefined') return []

  return new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(videoFile)
    video.src = url
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true

    const frames = []
    let settled = false
    let timeoutId = null

    const finish = (result) => {
      if (settled) return
      settled = true
      if (timeoutId) clearTimeout(timeoutId)
      video.onloadedmetadata = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      video.remove()
      resolve(result)
    }

    video.onloadedmetadata = async () => {
      if (!video.videoWidth || !video.videoHeight) {
        finish([])
        return
      }

      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 3
      const timestamps = buildKeyframeFractions(count).map((fraction) => fraction * duration)

      const canvas = document.createElement('canvas')
      const scale = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight))
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
      const ctx = canvas.getContext('2d')

      if (!ctx) {
        finish([])
        return
      }

      for (const time of timestamps) {
        if (settled) break
        const seekOk = await seekToTime(video, time, duration)
        if (!seekOk || settled) continue

        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
          const base64 = dataUrl.split(',')[1]
          if (base64) frames.push(base64)
        } catch {
          // Continue to next timestamp
        }
      }

      finish(frames)
    }

    video.onerror = () => finish([])

    timeoutId = setTimeout(() => {
      finish([...frames])
    }, VIDEO_DECODE_TIMEOUT_MS)
  })
}

/** Resizes and compresses a photo file into a lightweight JPEG base64 payload. */
export async function compressPhotoForAi(fileOrDataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image()

    img.onload = () => {
      const scale = Math.min(1, 1000 / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Canvas context unavailable'))
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
      resolve(dataUrl.split(',')[1])
    }

    img.onerror = () => reject(new Error('Image failed to decode'))

    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl
    } else {
      const reader = new FileReader()
      reader.onload = () => {
        img.src = reader.result
      }
      reader.onerror = reject
      reader.readAsDataURL(fileOrDataUrl)
    }
  })
}

function isVideoAttachment(item) {
  return Boolean(item?.kind === 'video' || item?.type?.startsWith('video/'))
}

/** Scans attached image files for shutter time, device identity, and embedded GPS tags. */
export async function collectExifAcrossImages(photos) {
  const imageItems = photos.filter((item) => !isVideoAttachment(item))
  if (imageItems.length === 0) {
    return {
      exifData: emptyExifResult(false),
      imageCount: 0,
      videoCount: photos.length,
    }
  }

  let bestExif = emptyExifResult(false)
  let anyImageHasExif = false

  for (const item of imageItems) {
    const original = item.sourceFile ?? item.file
    if (!original) continue

    const exif = await extractExifData(original)
    if (exif.hasCameraMetadata) anyImageHasExif = true

    if (!bestExif.hasCameraMetadata && exif.hasCameraMetadata) {
      bestExif = { ...exif }
    }
    if (bestExif.latitude == null && exif.latitude != null) {
      bestExif.latitude = exif.latitude
      bestExif.longitude = exif.longitude
      bestExif.isWithinValencia = exif.isWithinValencia
    }
    if (!bestExif.dateTimeOriginal && exif.dateTimeOriginal) {
      bestExif.dateTimeOriginal = exif.dateTimeOriginal
      bestExif.isStale = exif.isStale
      bestExif.ageHours = exif.ageHours
    }
  }

  bestExif.isWebOrStockImage = !anyImageHasExif

  return {
    exifData: bestExif,
    imageCount: imageItems.length,
    videoCount: photos.length - imageItems.length,
  }
}

async function prepareImageItem(item, index) {
  const source = item.dataUrl ?? item.sourceFile ?? item.file
  if (!source) {
    return { kind: 'image', mode: 'unreadable', parts: [], label: `Photo ${index + 1}` }
  }

  let base64 = await compressPhotoForAi(source).catch(() => null)
  if (!base64 && typeof item.dataUrl === 'string') {
    base64 = item.dataUrl.includes(',') ? item.dataUrl.split(',')[1] : item.dataUrl
  }

  if (!base64) {
    return { kind: 'image', mode: 'unreadable', parts: [], label: `Photo ${index + 1}` }
  }

  return {
    kind: 'image',
    mode: 'image',
    parts: [{ inlineData: { mimeType: 'image/jpeg', data: base64 } }],
    label: `Photo ${index + 1}`,
  }
}

async function prepareVideoItem(item, index, inlineBudget) {
  const original = item.sourceFile ?? item.file
  if (!original) {
    return { kind: 'video', mode: 'unreadable', reason: 'missing_file', parts: [], label: `Video ${index + 1}` }
  }

  const normalizedMime = normalizeVideoMimeType(item.type || original.type, item.label || original.name)
  const canSendFullVideo = Boolean(
    normalizedMime &&
      original.size > 0 &&
      original.size <= MAX_INLINE_VIDEO_BYTES &&
      original.size <= inlineBudget.remaining,
  )

  if (canSendFullVideo) {
    try {
      const base64 = await readBlobAsBase64(original)
      inlineBudget.remaining -= original.size
      const sizeMb = (original.size / (1024 * 1024)).toFixed(1)
      return {
        kind: 'video',
        mode: 'full_video',
        videoFile: original,
        parts: [{ inlineData: { mimeType: normalizedMime, data: base64 } }],
        label: `Video ${index + 1} (${sizeMb} MB full clip with audio)`,
      }
    } catch {
      // Fall back to keyframes below if FileReader fails
    }
  }

  const frames = await extractVideoKeyframes(original, VIDEO_KEYFRAME_COUNT)
  if (frames.length === 0) {
    return {
      kind: 'video',
      mode: 'unreadable',
      reason: 'decode_failed',
      parts: [],
      label: `Video ${index + 1}`,
    }
  }

  const reason = !normalizedMime ? 'unsupported_format' : 'size_limit'
  return {
    kind: 'video',
    mode: 'video_keyframes',
    reason,
    parts: frames.map((frame) => ({ inlineData: { mimeType: 'image/jpeg', data: frame } })),
    label: `Video ${index + 1} (${frames.length} extracted keyframes)`,
  }
}

/** Encodes attached photos and videos into Gemini inlineData request parts. */
export async function prepareAllAttachments(photos) {
  const inlineBudget = { remaining: MAX_TOTAL_INLINE_BYTES }
  const prepared = []

  for (let i = 0; i < photos.length; i++) {
    const item = photos[i]
    if (isVideoAttachment(item)) {
      prepared.push(await prepareVideoItem(item, i, inlineBudget))
    } else {
      prepared.push(await prepareImageItem(item, i))
    }
  }

  return prepared
}

/** Downgrades full inline video payloads to sampled JPEG keyframes on multimodal retry. */
export async function replaceFullVideosWithKeyframes(preparedItems) {
  const nextItems = []
  for (const item of preparedItems) {
    if (item.mode !== 'full_video' || !item.videoFile) {
      nextItems.push(item)
      continue
    }

    const frames = await extractVideoKeyframes(item.videoFile, VIDEO_KEYFRAME_COUNT)
    if (frames.length === 0) {
      nextItems.push({ ...item, mode: 'unreadable', reason: 'decode_failed', parts: [] })
      continue
    }

    nextItems.push({
      ...item,
      mode: 'video_keyframes',
      reason: 'inline_video_fallback',
      parts: frames.map((frame) => ({ inlineData: { mimeType: 'image/jpeg', data: frame } })),
      label: `${item.label.split(' (')[0]} (${frames.length} extracted keyframes)`,
    })
  }
  return nextItems
}
