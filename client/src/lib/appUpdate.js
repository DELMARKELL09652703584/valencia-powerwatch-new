import { registerSW } from 'virtual:pwa-register'

let state = { available: false, checking: false, message: '' }
let registration
let activateUpdate
let started = false
const listeners = new Set()

function setState(changes) {
  state = { ...state, ...changes }
  listeners.forEach((listener) => listener())
}

export function subscribeToAppUpdates(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getAppUpdateState() {
  return state
}

function showWaitingUpdate() {
  if (registration?.waiting && navigator.serviceWorker.controller) {
    setState({ available: true, message: '' })
    return true
  }
  return false
}

export function startAppUpdates() {
  if (started || !('serviceWorker' in navigator)) return
  started = true
  activateUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      setState({ available: true, message: '' })
    },
    onRegisteredSW(_url, workerRegistration) {
      registration = workerRegistration
      showWaitingUpdate()
    },
  })

  // Check again after the app has been left open or regains connectivity.
  const checkInBackground = () => {
    if (navigator.onLine && registration) registration.update().catch(() => {})
  }
  window.addEventListener('online', checkInBackground)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkInBackground()
  })
  window.setInterval(checkInBackground, 60 * 60 * 1000)
}

export async function checkForAppUpdates() {
  if (state.checking) return
  if (!('serviceWorker' in navigator)) {
    setState({ message: 'App updates are not available in this browser.' })
    return
  }
  if (!navigator.onLine) {
    setState({ message: 'Connect to the internet to check for updates.' })
    return
  }
  setState({ checking: true, message: '' })
  try {
    registration ||= await navigator.serviceWorker.getRegistration()
    if (!registration) {
      setState({ message: 'App updates are not available in this browser.' })
      return
    }
    if (showWaitingUpdate()) return
    await registration.update()
    const worker = registration.installing
    if (worker && worker.state !== 'installed' && worker.state !== 'redundant') {
      await new Promise((resolve) => {
        const timer = window.setTimeout(finish, 15000)
        function finish() {
          window.clearTimeout(timer)
          worker.removeEventListener('statechange', onStateChange)
          resolve()
        }
        function onStateChange() {
          if (worker.state === 'installed' || worker.state === 'redundant') finish()
        }
        worker.addEventListener('statechange', onStateChange)
        onStateChange()
      })
    }
    if (!showWaitingUpdate() && !state.available) setState({ message: 'No update found yet.' })
  } catch {
    setState({ message: 'Could not check for updates. Try again.' })
  } finally {
    setState({ checking: false })
  }
}

export function applyAppUpdate() {
  if (state.available) activateUpdate?.(true)
}
