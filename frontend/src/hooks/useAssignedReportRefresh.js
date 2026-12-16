import { useEffect } from 'react'
import { OFFLINE_SYNC_COMPLETE_EVENT } from '../lib/offlineQueue'

// Refresh visible staff pages even when Realtime is not enabled in Supabase.
export function useAssignedReportRefresh(setReloadKey) {
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setReloadKey((value) => value + 1)
    }
    const refreshAfterSync = () => setReloadKey((value) => value + 1)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener(OFFLINE_SYNC_COMPLETE_EVENT, refreshAfterSync)
    const timer = window.setInterval(refresh, 30000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener(OFFLINE_SYNC_COMPLETE_EVENT, refreshAfterSync)
      window.clearInterval(timer)
    }
  }, [setReloadKey])
}
