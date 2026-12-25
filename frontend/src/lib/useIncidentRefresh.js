import { useEffect, useEffectEvent } from 'react'
import { supabase } from './supabase'

// Subscribe to one authorized report. Poll when Realtime is unavailable and
// catch up on focus, including after an offline PWA session.
export function useIncidentRefresh(reference, refresh) {
  const onRefresh = useEffectEvent(refresh)
  useEffect(() => {
    if (!supabase || !reference || reference.startsWith('OFFLINE-')) return
    let connected = false
    let active = true
    let running = false
    let pending = false
    async function update() {
      if (!active || document.hidden || navigator.onLine === false) return
      if (running) { pending = true; return }
      running = true
      try { await onRefresh() } catch { /* Keep the last successful view when offline. */ }
      finally {
        running = false
        if (pending && active) { pending = false; update() }
      }
    }
    const channel = supabase.channel('incident-' + reference)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'reports', filter: 'reference=eq.' + reference }, update)
      .subscribe(status => {
        connected = status === 'SUBSCRIBED'
        if (connected) update()
      })
    const timer = setInterval(() => { if (!connected) update() }, 12000)
    window.addEventListener('online', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('online', update)
      document.removeEventListener('visibilitychange', update)
      supabase.removeChannel(channel)
    }
  }, [reference])
}
