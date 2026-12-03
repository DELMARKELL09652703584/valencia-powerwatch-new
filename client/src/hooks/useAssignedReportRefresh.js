import { useEffect } from 'react'

// Refresh visible staff pages even when Realtime is not enabled in Supabase.
export function useAssignedReportRefresh(setReloadKey) {
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') setReloadKey((value) => value + 1)
    }
    document.addEventListener('visibilitychange', refresh)
    const timer = window.setInterval(refresh, 30000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.clearInterval(timer)
    }
  }, [setReloadKey])
}
