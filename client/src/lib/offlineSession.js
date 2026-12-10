import { isOfflineNetworkError, isOnlineStatus } from './offlineQueue.js'

export const REMEMBERED_OFFLINE_ACCOUNT_KEY = 'pw:remembered-offline-account'
export const OFFLINE_UNLOCK_USER_KEY = 'pw:offline-unlock-user'
export const OFFLINE_SESSION_UPDATED_EVENT = 'pw:offline-session-updated'
export const SPA_NAVIGATE_EVENT = 'pw:navigate'

function safeStorage() {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

export function isOfflineAllowedRole(role) {
  const normalized = String(role || '').toLowerCase()
  return normalized === 'resident' || normalized === 'staff'
}

export function readRememberedOfflineAccount() {
  const storage = safeStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(REMEMBERED_OFFLINE_ACCOUNT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed?.id || !isOfflineAllowedRole(parsed.role)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveRememberedOfflineAccount({ user, role, profile = null, autoResume } = {}) {
  const storage = safeStorage()
  if (!storage || !user?.id) return null

  const resolvedRole = String(
    role || profile?.role || user.user_metadata?.role || user.app_metadata?.role || 'resident',
  ).toLowerCase()

  if (!isOfflineAllowedRole(resolvedRole)) {
    return null
  }

  const existing = readRememberedOfflineAccount()
  const prior = existing?.id === user.id ? existing : null
  const meta = user.user_metadata ?? {}

  const record = {
    id: user.id,
    email: user.email || profile?.email || prior?.email || '',
    role: resolvedRole,
    fullName:
      profile?.full_name ||
      meta.full_name ||
      prior?.fullName ||
      (user.email ? user.email.split('@')[0] : ''),
    barangay: profile?.address || meta.barangay || meta.address || prior?.barangay || '',
    contactNumber: profile?.contact_number || meta.contact_number || prior?.contactNumber || '',
    autoResume: typeof autoResume === 'boolean' ? autoResume : (prior?.autoResume ?? true),
    savedAt: new Date().toISOString(),
  }

  try {
    storage.setItem(REMEMBERED_OFFLINE_ACCOUNT_KEY, JSON.stringify(record))
  } catch {
    // Ignore quota/private-mode storage issues
  }
  return record
}

export function clearRememberedOfflineAccount() {
  const storage = safeStorage()
  if (!storage) return
  try {
    storage.removeItem(REMEMBERED_OFFLINE_ACCOUNT_KEY)
    storage.removeItem(OFFLINE_UNLOCK_USER_KEY)
  } catch {
    // Ignore storage removal errors
  }
}

export function unlockOfflineAccount(account = readRememberedOfflineAccount()) {
  const storage = safeStorage()
  if (!storage || !account?.id || !isOfflineAllowedRole(account.role)) return false
  try {
    storage.setItem(OFFLINE_UNLOCK_USER_KEY, account.id)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OFFLINE_SESSION_UPDATED_EVENT))
    }
    return true
  } catch {
    return false
  }
}

export function clearOfflineUnlock() {
  const storage = safeStorage()
  if (!storage) return
  try {
    storage.removeItem(OFFLINE_UNLOCK_USER_KEY)
  } catch {
    // Ignore storage removal errors
  }
}

export function isOfflineUnlockActive() {
  const storage = safeStorage()
  const remembered = readRememberedOfflineAccount()
  if (!storage || !remembered) return false
  try {
    return storage.getItem(OFFLINE_UNLOCK_USER_KEY) === remembered.id
  } catch {
    return false
  }
}

export function readCachedSupabaseSession() {
  const storage = safeStorage()
  if (!storage) return null
  const remembered = readRememberedOfflineAccount()

  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (!key || !/^sb-.*-auth-token$/i.test(key)) continue
      const raw = storage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw)
      const session = parsed?.currentSession?.user ? parsed.currentSession : parsed
      if (!session?.user?.id) continue

      const role = String(
        session.user.user_metadata?.role ||
          session.user.app_metadata?.role ||
          (remembered?.id === session.user.id ? remembered.role : '') ||
          'resident',
      ).toLowerCase()

      if (!isOfflineAllowedRole(role)) continue
      return {
        ...session,
        resolvedRole: role,
      }
    }
  } catch {
    // Ignore malformed auth cache entries
  }
  return null
}

function buildSyntheticSession(account) {
  if (!account) return null
  if (account.user?.id) {
    return {
      ...account,
      isOfflineSession: true,
    }
  }

  return {
    access_token: '',
    refresh_token: '',
    expires_at: 0,
    token_type: 'bearer',
    isOfflineSession: true,
    user: {
      id: account.id,
      email: account.email || '',
      aud: 'authenticated',
      user_metadata: {
        role: account.role,
        full_name: account.fullName || '',
        barangay: account.barangay || '',
        address: account.barangay || '',
        contact_number: account.contactNumber || '',
      },
    },
  }
}

export function getOfflineFallbackSession() {
  const cached = readCachedSupabaseSession()
  if (cached) return buildSyntheticSession(cached)

  const remembered = readRememberedOfflineAccount()
  if (remembered && (remembered.autoResume || isOfflineUnlockActive())) {
    return buildSyntheticSession(remembered)
  }

  return null
}

async function getSessionWithFastFallback(client, timeoutMs = 2500) {
  if (!client?.auth) return { session: null, error: null, timedOut: false }
  const cached = readCachedSupabaseSession()

  // Only race against timeout when a local resident/staff token cache exists so
  // Supabase's offline token-refresh retries never freeze mobile launch for 26s.
  if (!cached) {
    const { data, error } = await client.auth.getSession()
    return { session: data?.session ?? null, error: error ?? null, timedOut: false }
  }

  let timerId = null
  const result = await Promise.race([
    client.auth.getSession().then(({ data, error }) => ({
      session: data?.session ?? null,
      error: error ?? null,
      timedOut: false,
    })),
    new Promise((resolve) => {
      timerId = setTimeout(
        () => resolve({ session: null, error: null, timedOut: true }),
        timeoutMs,
      )
    }),
  ]).finally(() => {
    if (timerId) clearTimeout(timerId)
  })

  return result
}

export async function getResilientSession(client, { timeoutMs = 2500 } = {}) {
  const fallback = getOfflineFallbackSession()

  if (!isOnlineStatus()) {
    return {
      session: fallback,
      fromOfflineCache: Boolean(fallback),
      networkUnreachable: true,
    }
  }

  if (!client?.auth) {
    return { session: fallback, fromOfflineCache: Boolean(fallback), networkUnreachable: false }
  }

  try {
    const { session, error, timedOut } = await getSessionWithFastFallback(client, timeoutMs)
    if (session?.user?.id) {
      saveRememberedOfflineAccount({ user: session.user })
      clearOfflineUnlock()
      return { session, fromOfflineCache: false, networkUnreachable: false }
    }

    if (fallback && (timedOut || !error || isOfflineNetworkError(error))) {
      return {
        session: fallback,
        fromOfflineCache: true,
        networkUnreachable: Boolean(timedOut || isOfflineNetworkError(error)),
      }
    }

    return { session: null, fromOfflineCache: false, networkUnreachable: Boolean(error && isOfflineNetworkError(error)) }
  } catch (error) {
    if (fallback && isOfflineNetworkError(error)) {
      return { session: fallback, fromOfflineCache: true, networkUnreachable: true }
    }
    return { session: null, fromOfflineCache: false, networkUnreachable: isOfflineNetworkError(error) }
  }
}

export async function getResilientUserId(client, lastKnownUserId = null) {
  const remembered = readRememberedOfflineAccount()
  const fallbackId =
    lastKnownUserId ||
    readCachedSupabaseSession()?.user?.id ||
    (remembered && (remembered.autoResume || isOfflineUnlockActive()) ? remembered.id : null)

  if (!client) return fallbackId

  if (!isOnlineStatus()) {
    return fallbackId
  }

  const { session } = await getResilientSession(client, { timeoutMs: 2500 })
  return session?.user?.id ?? fallbackId ?? null
}

function resolveAuthEndpointConfig(client, options = {}) {
  const envUrl = import.meta.env ? import.meta.env.VITE_SUPABASE_URL : ''
  const envKey = import.meta.env ? import.meta.env.VITE_SUPABASE_ANON_KEY : ''
  const rawBaseUrl = String(options.authUrl || client?.supabaseUrl || envUrl || '')
    .trim()
    .replace(/\/+$/, '')
  const tokenEndpoint = rawBaseUrl
    ? rawBaseUrl.endsWith('/auth/v1')
      ? `${rawBaseUrl}/token?grant_type=refresh_token`
      : `${rawBaseUrl}/auth/v1/token?grant_type=refresh_token`
    : ''
  const anonKey = String(options.anonKey || client?.supabaseKey || envKey || '').trim()
  return { tokenEndpoint, anonKey }
}

async function tryDirectTokenRefresh(client, refreshToken, options = {}) {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false
  if (!isOnline || !refreshToken) return null

  const { tokenEndpoint, anonKey } = resolveAuthEndpointConfig(client, options)
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null)
  if (!tokenEndpoint || !anonKey || typeof fetchImpl !== 'function') return null

  let response
  try {
    response = await fetchImpl(tokenEndpoint, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    })
  } catch {
    return null
  }

  if (!response?.ok) {
    if (response?.status === 400 || response?.status === 401 || response?.status === 403) {
      throw new Error('Your session expired. Sign in again to finish syncing queued offline reports.')
    }
    return null
  }

  const payload = await response.json().catch(() => null)
  if (!payload?.access_token) return null

  const nextRefreshToken = payload.refresh_token || refreshToken
  if (typeof client?.auth?.setSession === 'function') {
    const applied = await client.auth.setSession({
      access_token: payload.access_token,
      refresh_token: nextRefreshToken,
    })
    if (applied?.error) {
      if (isOfflineNetworkError(applied.error)) return null
      throw new Error('Your session expired. Sign in again to finish syncing queued offline reports.')
    }
    if (applied?.data?.session) {
      saveRememberedOfflineAccount({ user: applied.data.session.user })
      clearOfflineUnlock()
      return applied.data.session
    }
  }

  if (payload.user) {
    const session = {
      access_token: payload.access_token,
      refresh_token: nextRefreshToken,
      user: payload.user,
      token_type: payload.token_type || 'bearer',
      expires_in: payload.expires_in,
      expires_at: payload.expires_at,
    }
    saveRememberedOfflineAccount({ user: session.user })
    clearOfflineUnlock()
    return session
  }

  return null
}

export async function ensureOnlineSessionForSync(client, options = {}) {
  if (!client?.auth) return null
  const cached = readCachedSupabaseSession()
  let activeSession = null
  let sessionError = null

  try {
    const { data, error } = await client.auth.getSession()
    activeSession = data?.session ?? null
    sessionError = error ?? null
  } catch (err) {
    sessionError = err
  }

  if (activeSession) {
    const expiresMs = Number(activeSession.expires_at || 0) * 1000
    if (expiresMs && expiresMs - Date.now() > 30_000) {
      return activeSession
    }
  } else if (sessionError && !cached?.refresh_token && isOfflineNetworkError(sessionError)) {
    throw sessionError
  }

  const refreshToken = activeSession?.refresh_token || cached?.refresh_token
  if (refreshToken && typeof client.auth.refreshSession === 'function') {
    let refreshed
    try {
      refreshed = activeSession
        ? await client.auth.refreshSession()
        : await client.auth.refreshSession({ refresh_token: refreshToken })
    } catch (err) {
      refreshed = { data: null, error: err }
    }
    if (refreshed?.error) {
      if (isOfflineNetworkError(refreshed.error)) {
        // GoTrueClient caches refresh failures for 60s; recover via direct token refresh once back online.
        const directSession = await tryDirectTokenRefresh(client, refreshToken, options)
        if (directSession) return directSession
        throw refreshed.error
      }
      if (!activeSession) throw new Error('Your session expired. Sign in again to finish syncing queued offline reports.')
    }
    if (refreshed?.data?.session) {
      saveRememberedOfflineAccount({ user: refreshed.data.session.user })
      clearOfflineUnlock()
      return refreshed.data.session
    }
  } else if (sessionError && isOfflineNetworkError(sessionError)) {
    throw sessionError
  }

  if (activeSession) return activeSession
  if (isOfflineUnlockActive() && readRememberedOfflineAccount()) {
    throw new Error('Sign in once while online to finish uploading queued offline reports.')
  }
  return null
}

export function navigateTo(target, { replace = false } = {}) {
  if (typeof window === 'undefined' || !target) return
  try {
    const url = new URL(target, window.location.origin)
    if (url.origin !== window.location.origin) {
      window.location.assign(target)
      return
    }
    const next = `${url.pathname}${url.search}${url.hash}`
    if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== next) {
      if (replace) {
        window.history.replaceState({}, '', next)
      } else {
        window.history.pushState({}, '', next)
      }
    }
    window.dispatchEvent(new CustomEvent(SPA_NAVIGATE_EVENT, { detail: { pathname: url.pathname } }))
    if (!url.hash) window.scrollTo(0, 0)
  } catch {
    if (replace) window.location.replace(target)
    else window.location.assign(target)
  }
}
