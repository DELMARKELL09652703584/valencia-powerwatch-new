/**
 * Translate raw database, Supabase, PostgREST, auth, and network errors into
 * clear, non-technical messages safe to show in the UI.
 */

const TECHNICAL_PATTERNS = [
  /\bPGRST\d+\b/i,
  /\bSQLSTATE\b/i,
  /\bJWT\b/i,
  /violates (?:row-level security|unique constraint|foreign key|check constraint|not-null)/i,
  /permission denied for (?:table|relation|schema|function)/i,
  /column ["']?\w+["']? of relation/i,
  /relation ["']?[\w.]+["']? does not exist/i,
  /could not find the ['"]?\w+['"]? column/i,
  /syntax error at or near/i,
  /duplicate key value violates/i,
  /TypeError:|ReferenceError:|SyntaxError:/,
]

/** Map Supabase / network / SQL errors to clear human-readable messages. */
export function formatErrorMessage(
  error,
  fallback = 'Something went wrong. Please check your connection and try again.',
) {
  if (!error) return fallback

  const raw = typeof error === 'string' ? error : String(error.message ?? '').trim()
  const code = typeof error === 'object' && error !== null ? String(error.code ?? '').trim() : ''
  const lower = raw.toLowerCase()

  if (!raw && !code) return fallback

  if (lower.includes('already_reported')) {
    return 'You already have an active report for this outage.'
  }

  if (lower.includes('email not confirmed')) {
    return 'Email not confirmed — please confirm your email first, or resend the link below.'
  }

  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return 'Incorrect email or password. Check your details and try again.'
  }

  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'An account with this email already exists.'
  }

  if (lower.includes('rate limit') || code === '429' || lower.includes('too many requests')) {
    return 'Too many attempts right now. Please wait a moment and try again.'
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('err_connection') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return 'Unable to reach the server. Check your internet connection and try again.'
  }

  if (code === '23505' || lower.includes('duplicate key value')) {
    return 'A matching record already exists. Check for duplicates and try again.'
  }

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('not authorized')
  ) {
    return 'Your account does not have permission for this action.'
  }

  if (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    lower.includes('schema cache') ||
    lower.includes('does not exist')
  ) {
    return 'This feature needs a database update before it can save. Contact your administrator.'
  }

  if (lower.includes('jwt expired') || lower.includes('session expired') || lower.includes('not authenticated')) {
    return 'Your session expired. Sign in again to continue.'
  }

  if (TECHNICAL_PATTERNS.some((pattern) => pattern.test(raw)) || raw.length > 180) {
    return fallback
  }

  return raw
}

/** Map browser geolocation error codes into clear user guidance. */
export function formatLocationError(error, { forNavigation = false } = {}) {
  const denied = typeof error === 'object' && error !== null && (error.code === 1 || error.code === error.PERMISSION_DENIED)
  if (denied) {
    return forNavigation
      ? 'Location access is blocked. Allow it in your browser settings to navigate.'
      : 'Location permission was denied. You can still place the pin on the map.'
  }
  const unavailable = typeof error === 'object' && error !== null && error.code === 2
  if (unavailable) {
    return forNavigation
      ? 'No GPS signal right now. Move to an open area and try again.'
      : 'No GPS signal right now. Place the pin on the map instead.'
  }
  const timeout = typeof error === 'object' && error !== null && error.code === 3
  if (timeout) {
    return forNavigation
      ? 'GPS request timed out. Move to an open area and try again.'
      : 'Locating took too long. Try again or place the pin on the map.'
  }
  return forNavigation
    ? 'Could not read your GPS. Move to an open area and try again.'
    : 'Your location could not be read. Place the pin on the map instead.'
}
