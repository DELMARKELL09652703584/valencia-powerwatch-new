/**
 * Shared formatting and text normalization helpers used across resident,
 * field-staff, and admin portals.
 */

/** Trims and collapses repeated whitespace into lowercase for resilient string matching. */
export function normalizeText(value) {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/** Produces a canonical lowercase barangay key for matching reports and lookups. */
export function normalizeBarangayName(value) {
  return normalizeText(value)
}

/** Formats GPS coordinates to a readable fixed-decimal pair. */
export function formatCoordinates(lat, lng, precision = 5) {
  const parsedLat = Number(lat)
  const parsedLng = Number(lng)
  if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) return ''
  return `${parsedLat.toFixed(precision)}, ${parsedLng.toFixed(precision)}`
}

/** Formats a timestamp into a concise localized date+time label. */
export function formatDateTime(
  value,
  { locale = 'en-US', fallback = '—', includeYear = true } = {},
) {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Formats a calendar date ("YYYY-MM-DD" or ISO string) without timezone drift. */
export function formatDateOnly(value, { locale = 'en-US', fallback = '' } = {}) {
  if (!value) return fallback
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T00:00:00` : value
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return value ?? fallback
  return date.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * Formats an elapsed relative time string ("Just now", "5m ago", "2h ago", "3d ago")
 * with optional localization and max-day threshold before falling back to a date label.
 */
export function formatRelativeTime(
  value,
  {
    nowMs = Date.now(),
    t,
    locale = 'en-US',
    fallback = '',
    maxDays = Infinity,
    includeYear = true,
    shortMinuteLabel = false,
  } = {},
) {
  if (!value) return fallback
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return fallback || String(value)

  const refNow = Number.isFinite(nowMs) ? nowMs : date.getTime()
  const diffMs = Math.max(0, refNow - date.getTime())
  const diffMinutes = Math.floor(diffMs / 60000)

  if (diffMinutes < 1) {
    const label = shortMinuteLabel ? 'just now' : 'Just now'
    return t ? t(label) : label
  }
  if (diffMinutes < 60) {
    if (shortMinuteLabel) {
      return t ? t('{minutes} min ago', { minutes: diffMinutes }) : `${diffMinutes} min ago`
    }
    return t ? t('{minutes}m ago', { minutes: diffMinutes }) : `${diffMinutes}m ago`
  }

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) {
    if (shortMinuteLabel) {
      return t ? t('{hours} h ago', { hours: diffHours }) : `${diffHours} h ago`
    }
    return t ? t('{hours}h ago', { hours: diffHours }) : `${diffHours}h ago`
  }

  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < maxDays) {
    return t ? t('{days}d ago', { days: diffDays }) : `${diffDays}d ago`
  }

  return date.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  })
}

/** Formats a Date instance into a local YYYY-MM-DD key (avoids UTC day drift in UTC+8). */
export function formatLocalDateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Formats elapsed hours between two ISO timestamps (e.g. "2.5h") for analytics ledgers. */
export function calculateDurationHours(startIso, endIso) {
  if (!startIso || !endIso) return '—'
  const start = new Date(startIso).getTime()
  const end = new Date(endIso).getTime()
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—'
  const diffHours = (end - start) / (1000 * 60 * 60)
  return `${diffHours.toFixed(1)}h`
}
