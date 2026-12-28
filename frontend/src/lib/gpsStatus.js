/**
 * Unified GPS health evaluation, timestamp formatting, and accuracy labels
 * across Staff Map, Resident Report Submission, Resident Live Tracking, and Admin Map.
 */

export const GPS_STALE_AFTER_MS = 60_000
export const GPS_WEAK_ACCURACY_METERS = 50

export function formatGpsTimestamp(timestampMs, locale = 'en-PH') {
  if (!Number.isFinite(timestampMs)) return ''
  const date = new Date(timestampMs)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function formatGpsAge(timestampMs, nowMs = Date.now()) {
  if (!Number.isFinite(timestampMs)) return ''
  const diffSeconds = Math.max(0, Math.floor((nowMs - timestampMs) / 1000))
  if (diffSeconds < 5) return 'just now'
  if (diffSeconds < 60) return `${diffSeconds}s ago`
  const diffMinutes = Math.floor(diffSeconds / 60)
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  return `${diffHours}h ago`
}

/**
 * Derive current GPS health state cleanly without duplicating threshold checks.
 * States: 'denied' | 'unavailable' | 'acquiring' | 'stale' | 'active' | 'idle'
 */
export function evaluateGpsState({
  hasFix = false,
  accuracy = null,
  updatedAt = null,
  errorState = '',
  isLocating = false,
  nowMs = Date.now(),
  staleAfterMs = GPS_STALE_AFTER_MS,
} = {}) {
  const updatedMs =
    typeof updatedAt === 'number'
      ? updatedAt
      : updatedAt
        ? Date.parse(updatedAt)
        : NaN
  const hasTimestamp = Number.isFinite(updatedMs)
  const ageMs = hasTimestamp ? Math.max(0, nowMs - updatedMs) : null
  const parsedAccuracy =
    accuracy !== null && accuracy !== undefined && accuracy !== '' ? Number(accuracy) : NaN
  const roundedAccuracy = Number.isFinite(parsedAccuracy) ? Math.round(parsedAccuracy) : null
  const isWeak = roundedAccuracy !== null && roundedAccuracy > GPS_WEAK_ACCURACY_METERS

  if (errorState === 'denied') {
    return {
      state: 'denied',
      badge: 'Location blocked',
      detail: 'Allow browser location permission to capture live GPS.',
      timeMs: hasTimestamp ? updatedMs : null,
      ageMs,
      accuracyMeters: roundedAccuracy,
      isWeak,
    }
  }

  if (errorState === 'unavailable') {
    return {
      state: 'unavailable',
      badge: 'No GPS signal',
      detail: hasTimestamp
        ? 'GPS signal lost — showing last known position.'
        : 'Move to an open area or place the pin manually.',
      timeMs: hasTimestamp ? updatedMs : null,
      ageMs,
      accuracyMeters: roundedAccuracy,
      isWeak,
    }
  }

  if (isLocating && !hasFix) {
    return {
      state: 'acquiring',
      badge: 'Checking GPS…',
      detail: 'Waiting for a satellite fix…',
      timeMs: null,
      ageMs: null,
      accuracyMeters: null,
      isWeak: false,
    }
  }

  if (hasFix) {
    const isStale = ageMs !== null && ageMs > staleAfterMs
    if (isStale) {
      return {
        state: 'stale',
        badge: 'GPS stale',
        detail: 'Location has not updated recently. Tap locate to refresh.',
        timeMs: updatedMs,
        ageMs,
        accuracyMeters: roundedAccuracy,
        isWeak,
      }
    }

    return {
      state: 'active',
      badge: isWeak ? 'GPS active (weak)' : 'GPS active',
      detail: isWeak
        ? 'Signal is approximate (>50 m). Move outdoors for better accuracy.'
        : 'Live GPS signal locked.',
      timeMs: hasTimestamp ? updatedMs : nowMs,
      ageMs: ageMs ?? 0,
      accuracyMeters: roundedAccuracy,
      isWeak,
    }
  }

  return {
    state: 'idle',
    badge: 'No GPS fix yet',
    detail: 'Tap locate to capture coordinates and accuracy.',
    timeMs: null,
    ageMs: null,
    accuracyMeters: null,
    isWeak: false,
  }
}
