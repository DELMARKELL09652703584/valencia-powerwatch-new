import { createClient } from "@supabase/supabase-js"

export const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL
export const supabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY

let allowOfflineStorageClear = false

export function markExplicitSignOutPending(active = true) {
  allowOfflineStorageClear = Boolean(active)
}

function createOfflineSafeAuthStorage() {
  if (typeof window === "undefined" || !window.localStorage) return undefined
  const storage = window.localStorage
  return {
    getItem(key) {
      return storage.getItem(key)
    },
    setItem(key, value) {
      storage.setItem(key, value)
    },
    removeItem(key) {
      // Preserve offline refresh credentials if Supabase auto-refresh fires while offline.
      if (!allowOfflineStorageClear && typeof navigator !== "undefined" && navigator.onLine === false) {
        return
      }
      storage.removeItem(key)
    },
  }
}

const offlineSafeStorage = createOfflineSafeAuthStorage()

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      ...(offlineSafeStorage ? { auth: { storage: offlineSafeStorage } } : {}),
    })
  : null

/**
 * Returns the configured Supabase client or throws a consistent error when
 * environment variables are missing.
 */
export function requireSupabaseClient() {
  if (!supabase) throw new Error('Supabase is not configured.')
  return supabase
}

/** Resolves the signed-in user id from the active Supabase session. */
export async function getSessionUserId(client = requireSupabaseClient()) {
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  return data.session?.user?.id ?? null
}

export function createUnpersistedClient() {
  if (!supabaseUrl || !supabaseAnonKey) return null
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}
