import { Suspense, useEffect, useState } from 'react'
import LanguageProvider from '../components/common/LanguageProvider'
import { AppUpdateNotice } from '../components/common/AppUpdate'
import { startOfflineAutoSync } from '../lib/reports'
import { navigateTo, SPA_NAVIGATE_EVENT } from '../lib/offlineSession'
import { startPhoneAlertWatcher } from '../lib/pushAlerts'
import Guard, { LoadingScreen } from './Guard'
import {
  defaultManifest,
  getSection,
  matches,
  normalizePath,
  resolvePage,
  sectionManifest,
} from './routes'

function shouldHandleSpaNavigation(url) {
  return (
    matches(url.pathname, '/community') ||
    matches(url.pathname, '/resident') ||
    matches(url.pathname, '/staff') ||
    url.pathname === '/login'
  )
}

function App() {
  const [rawPathname, setRawPathname] = useState(() => window.location.pathname)
  const pathname = normalizePath(rawPathname)
  const section = getSection(pathname)

  useEffect(() => {
    const syncPath = () => setRawPathname(window.location.pathname)
    const handleClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return
      }
      const anchor = event.target?.closest?.('a[href]')
      if (!anchor || anchor.hasAttribute('download')) return
      const targetAttr = anchor.getAttribute('target')
      if (targetAttr && targetAttr !== '_self') return
      const rawHref = anchor.getAttribute('href') || ''
      if (!rawHref || rawHref.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(rawHref)) return

      try {
        const url = new URL(anchor.href, window.location.origin)
        if (url.origin !== window.location.origin || !shouldHandleSpaNavigation(url)) return
        if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return
        event.preventDefault()
        navigateTo(`${url.pathname}${url.search}${url.hash}`)
      } catch {
        // Let the browser handle malformed URLs natively
      }
    }

    window.addEventListener('popstate', syncPath)
    window.addEventListener(SPA_NAVIGATE_EVENT, syncPath)
    document.addEventListener('click', handleClick)
    return () => {
      window.removeEventListener('popstate', syncPath)
      window.removeEventListener(SPA_NAVIGATE_EVENT, syncPath)
      document.removeEventListener('click', handleClick)
    }
  }, [])

  // Page title, robots meta and PWA manifest
  useEffect(() => {
    if (section === 'community' || section === 'staff') document.documentElement.dataset.portal = section
    else delete document.documentElement.dataset.portal
    document.title = section
      ? 'Valencia PowerWatch portal'
      : 'Power Outage Report Valencia City | Valencia PowerWatch'

    let robots = document.querySelector('meta[name="robots"]')
    if (!robots) {
      robots = document.createElement('meta')
      robots.name = 'robots'
      document.head.appendChild(robots)
    }
    robots.content = section ? 'noindex, nofollow' : 'index, follow'

    const manifestPath = section ? sectionManifest[section] : defaultManifest
    const existingManifest = document.querySelector('link[rel="manifest"]')
    if (!manifestPath) {
      existingManifest?.remove()
    } else if (!existingManifest) {
      const link = document.createElement('link')
      link.rel = 'manifest'
      link.href = manifestPath
      document.head.appendChild(link)
    } else if (existingManifest.getAttribute('href') !== manifestPath) {
      existingManifest.setAttribute('href', manifestPath)
    }
  }, [section])

  useEffect(() => startOfflineAutoSync(), [])
  useEffect(() => startPhoneAlertWatcher(), [])

  return (
    <LanguageProvider>
      <AppUpdateNotice />
      <Guard pathname={pathname} section={section}>
        <Suspense fallback={<LoadingScreen />}>
          <div key={pathname} className="pw-route-enter">
            {resolvePage(pathname, section)}
          </div>
        </Suspense>
      </Guard>
    </LanguageProvider>
  )
}

export default App
