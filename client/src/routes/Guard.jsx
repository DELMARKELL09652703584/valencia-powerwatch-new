import { useEffect, useState } from 'react'
import powerWatchLogo from '../assets/logo.svg'
import { isOnlineStatus } from '../lib/offlineQueue'
import {
  clearRememberedOfflineAccount,
  getOfflineFallbackSession,
  getResilientSession,
  isOfflineAllowedRole,
  navigateTo,
  OFFLINE_SESSION_UPDATED_EVENT,
  readRememberedOfflineAccount,
  saveRememberedOfflineAccount,
} from '../lib/offlineSession'
import { supabase } from '../lib/supabase'
import {
  authRoutes,
  isAllowedSection,
  matchesAny,
  portalForRole,
  privateRoutes,
  resetRoutes,
  sectionLogin,
} from './routes'

export function LoadingScreen() {
  return (
    <div role="status" className="pw-route-enter flex min-h-screen items-center justify-center bg-brand-paper px-4">
      <div className="pw-fade-up flex flex-col items-center gap-3">
        <img src={powerWatchLogo} alt="Loading PowerWatch" className="size-12 rounded-2xl shadow-sm ring-1 ring-black/5" />
        <div className="pw-shimmer h-1.5 w-28 rounded-full" aria-hidden="true" />
        <span className="text-xs font-semibold text-brand-muted">Loading PowerWatch...</span>
      </div>
    </div>
  )
}

/**
 * Handles authentication for every page:
 *  - loads the Supabase session and keeps it in sync
 *  - falls back instantly to cached mobile resident/staff sessions when offline
 *  - resolves the account's role from public.users (remembered cache/metadata fallback offline)
 *  - redirects signed-out users to their section's login, and signed-in users
 *    away from login pages or sections their role can't access
 */
function Guard({ pathname, section, children }) {
  const isAuthRoute = matchesAny(pathname, authRoutes)
  const isResetRoute = matchesAny(pathname, resetRoutes)
  const isPrivateRoute = matchesAny(pathname, privateRoutes) && !isAuthRoute
  const isAdminArea = section === 'admin'

  const [session, setSession] = useState(null)
  const [resolvedRole, setResolvedRole] = useState(null)
  const [authChecked, setAuthChecked] = useState(!supabase)

  const userId = session?.user?.id
  const metadataRole = session?.user?.user_metadata?.role
  const isOfflineSession = Boolean(session?.isOfflineSession)

  const rememberedAccount = readRememberedOfflineAccount()
  const offlineFallbackRole =
    (userId && rememberedAccount?.id === userId ? rememberedAccount?.role : null) ||
    metadataRole ||
    'resident'
  const offlineOverrideRole =
    userId && (isOfflineSession || !isOnlineStatus())
      ? (isAdminArea ? '' : offlineFallbackRole)
      : null

  const role =
    offlineOverrideRole !== null
      ? offlineOverrideRole
      : resolvedRole && resolvedRole.userId === userId
        ? resolvedRole.role
        : null
  const isActive =
    offlineOverrideRole !== null
      ? true
      : resolvedRole && resolvedRole.userId === userId
        ? resolvedRole.isActive !== false
        : true

  // Load the session cleanly without blocking offline launches on token-refresh timeouts
  useEffect(() => {
    if (!supabase) return undefined
    let active = true

    if (isAdminArea) {
      supabase.auth.getSession().then(({ data }) => {
        if (!active) return
        setSession(data.session)
        setAuthChecked(true)
      }).catch(() => {
        if (active) setAuthChecked(true)
      })
    } else {
      getResilientSession(supabase).then(({ session: nextSession }) => {
        if (!active) return
        setSession(nextSession)
        setAuthChecked(true)
      }).catch(() => {
        if (active) setAuthChecked(true)
      })
    }

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (nextSession?.user?.id) {
        setSession(nextSession)
        setAuthChecked(true)
        return
      }
      if (event === 'SIGNED_OUT') {
        if (!isAdminArea && (!isOnlineStatus() || readRememberedOfflineAccount()?.autoResume)) {
          const recovered = getOfflineFallbackSession()
          if (recovered) {
            setSession(recovered)
            setAuthChecked(true)
            return
          }
        }
        clearRememberedOfflineAccount()
        setSession(null)
        setAuthChecked(true)
        return
      }
      if (!isAdminArea) {
        getResilientSession(supabase).then(({ session: recovered }) => {
          if (!active) return
          setSession(recovered)
          setAuthChecked(true)
        }).catch(() => {})
      } else {
        setSession(null)
        setAuthChecked(true)
      }
    })

    const onOfflineSessionUpdated = () => {
      if (!active || isAdminArea) return
      const recovered = getOfflineFallbackSession()
      if (recovered) {
        setSession(recovered)
        setAuthChecked(true)
      }
    }
    window.addEventListener(OFFLINE_SESSION_UPDATED_EVENT, onOfflineSessionUpdated)

    return () => {
      active = false
      window.removeEventListener(OFFLINE_SESSION_UPDATED_EVENT, onOfflineSessionUpdated)
      data.subscription.unsubscribe()
    }
  }, [isAdminArea])

  // Resolve the account's real role from public.users when online
  useEffect(() => {
    if (!supabase || !userId || isOfflineSession || !isOnlineStatus()) return undefined

    let active = true
    const remembered = readRememberedOfflineAccount()
    const fallbackRole =
      (userId && remembered?.id === userId ? remembered?.role : null) ||
      metadataRole ||
      'resident'

    const queryPromise = supabase
      .from('users')
      .select('role, is_active, full_name, address, contact_number')
      .eq('id', userId)
      .maybeSingle()

    const timeoutPromise = isAdminArea
      ? null
      : new Promise((resolve) => setTimeout(() => resolve({ timedOut: true }), 2500))

    Promise.race(timeoutPromise ? [queryPromise, timeoutPromise] : [queryPromise])
      .then((res) => {
        if (!active) return
        if (res?.timedOut || res?.error || !res?.data) {
          setResolvedRole({ userId, role: fallbackRole, isActive: true })
          return
        }
        const liveRole = res.data.role || fallbackRole
        const liveActive = res.data.is_active !== false
        if (liveRole === 'admin' || !liveActive) {
          clearRememberedOfflineAccount()
        } else if (isOfflineAllowedRole(liveRole)) {
          saveRememberedOfflineAccount({
            user: session?.user,
            role: liveRole,
            profile: res.data,
          })
        }
        setResolvedRole({ userId, role: liveRole, isActive: liveActive })
      })
      .catch(() => {
        if (active) setResolvedRole({ userId, role: fallbackRole, isActive: true })
      })

    return () => {
      active = false
    }
  }, [userId, metadataRole, isOfflineSession, isAdminArea, session?.user])

  // Redirect rules
  useEffect(() => {
    if (!authChecked) return
    if (session && !role) return

    const redirectRoute = (target) => {
      if (section === 'admin' || target.startsWith('/admin')) {
        window.location.replace(target)
      } else {
        navigateTo(target, { replace: true })
      }
    }

    if (!isActive) {
      clearRememberedOfflineAccount()
      supabase.auth.signOut().finally(() => {
        redirectRoute(sectionLogin[section] || '/login')
      })
      return
    }

    if (isAuthRoute) {
      if (isResetRoute) return
      if (session && role) redirectRoute(portalForRole(role))
      return
    }

    if (isPrivateRoute) {
      if (!session) {
        redirectRoute(sectionLogin[section])
      } else if (role && !isAllowedSection(section, role)) {
        redirectRoute(portalForRole(role))
      }
    }
  }, [session, role, authChecked, isActive, section, isAuthRoute, isResetRoute, isPrivateRoute])

  if (!authChecked || (session && !role)) return <LoadingScreen />

  if (isPrivateRoute && (!session || !role || !isActive || !isAllowedSection(section, role))) return null
  if (isAuthRoute && !isResetRoute && session) return null

  return children
}

export default Guard
