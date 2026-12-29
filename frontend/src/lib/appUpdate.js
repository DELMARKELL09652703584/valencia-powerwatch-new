import { registerSW } from 'virtual:pwa-register'

const CURRENT_BUILD_INFO =
  typeof __APP_BUILD_INFO__ !== 'undefined' && __APP_BUILD_INFO__ ? __APP_BUILD_INFO__ : null

let state = {
  available: false,
  checking: false,
  message: '',
  messageValues: null,
  version: CURRENT_BUILD_INFO,
}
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

export function formatBuildLabel(info = CURRENT_BUILD_INFO) {
  if (!info) return ''
  const shortCommit = info.commit ? String(info.commit).slice(0, 7) : ''
  let builtText = ''
  if (info.builtAt) {
    const parsed = new Date(info.builtAt)
    if (!Number.isNaN(parsed.getTime())) {
      builtText = parsed.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    }
  }
  if (shortCommit && builtText) return `${shortCommit} (${builtText})`
  return shortCommit || builtText
}

function showWaitingUpdate() {
  if (registration?.waiting && navigator.serviceWorker.controller) {
    setState({ available: true, message: '', messageValues: null })
    return true
  }
  return false
}

async function fetchLiveServerVersion() {
  if (!navigator.onLine || typeof fetch !== 'function') return null
  try {
    const res = await fetch(`/app-version.json?ts=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return null
    const data = await res.json()
    return data && typeof data === 'object' ? data : null
  } catch {
    return null
  }
}

function hasDifferentServerBuild(remote) {
  if (!remote || !CURRENT_BUILD_INFO) return false
  if (remote.commit && CURRENT_BUILD_INFO.commit && remote.commit !== CURRENT_BUILD_INFO.commit) {
    return true
  }
  return Boolean(remote.builtAt && CURRENT_BUILD_INFO.builtAt && remote.builtAt !== CURRENT_BUILD_INFO.builtAt)
}

export function startAppUpdates() {
  if (started || !('serviceWorker' in navigator)) return
  started = true
  activateUpdate = registerSW({
    immediate: true,
    onNeedRefresh() {
      setState({ available: true, message: '', messageValues: null })
    },
    onRegisteredSW(_url, workerRegistration) {
      registration = workerRegistration
      if (!showWaitingUpdate() && navigator.onLine) {
        workerRegistration?.update().catch(() => {})
      }
    },
  })

  // Check again after the app has been left open or regains connectivity.
  const checkInBackground = () => {
    if (!navigator.onLine) return
    if (registration) registration.update().catch(() => {})
    fetchLiveServerVersion().then((remote) => {
      if (hasDifferentServerBuild(remote)) {
        setState({ available: true, message: '', messageValues: null })
      }
    })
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
    setState({ message: 'App updates are not available in this browser.', messageValues: null })
    return
  }
  if (!navigator.onLine) {
    setState({ message: 'Connect to the internet to check for updates.', messageValues: null })
    return
  }
  setState({ checking: true, message: '', messageValues: null })
  try {
    registration ||= await navigator.serviceWorker.getRegistration()
    if (!registration) {
      setState({ message: 'App updates are not available in this browser.', messageValues: null })
      return
    }
    if (showWaitingUpdate()) return

    const [remoteVersion] = await Promise.all([
      fetchLiveServerVersion(),
      registration.update().catch(() => {}),
    ])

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

    if (showWaitingUpdate()) return

    if (hasDifferentServerBuild(remoteVersion)) {
      setState({ available: true, message: '', messageValues: null })
      return
    }

    if (!state.available) {
      const versionLabel = formatBuildLabel(remoteVersion || CURRENT_BUILD_INFO)
      if (versionLabel) {
        setState({
          message: 'You are on the latest version ({version}).',
          messageValues: { version: versionLabel },
        })
      } else {
        setState({ message: 'No update found yet.', messageValues: null })
      }
    }
  } catch {
    setState({ message: 'Could not check for updates. Try again.', messageValues: null })
  } finally {
    setState({ checking: false })
  }
}

export async function applyAppUpdate() {
  if (!state.available) return
  if (registration?.waiting && navigator.serviceWorker?.controller && activateUpdate) {
    activateUpdate(true)
    return
  }
  if (registration) {
    await registration.update().catch(() => {})
    if (registration.waiting && activateUpdate) {
      activateUpdate(true)
      return
    }
    await registration.unregister().catch(() => {})
  }
  if ('caches' in window) {
    const keys = await caches.keys().catch(() => [])
    await Promise.all(
      keys
        .filter((key) => key.startsWith('workbox-'))
        .map((key) => caches.delete(key).catch(() => {})),
    )
  }
  window.location.reload()
}
