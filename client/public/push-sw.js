// Valencia PowerWatch — Service Worker Web Push & Click Deep-Link Handler
/* global clients */

self.addEventListener('push', (event) => {
  if (!event.data) return

  let payload = {}
  try {
    payload = event.data.json()
  } catch {
    payload = { title: 'Valencia PowerWatch', body: event.data.text() }
  }

  const title = payload.title || 'Valencia PowerWatch Alert'
  const options = {
    body: payload.body || 'Tap to view outage or dispatch details.',
    icon: payload.icon || '/icons/icon-192.png',
    badge: payload.badge || '/icons/icon-192.png',
    tag: payload.tag || `pw-alert-${Date.now()}`,
    renotify: true,
    requireInteraction: payload.priority === 'high',
    data: {
      url: payload.url || '/community/notifications',
    },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetPath = event.notification?.data?.url || '/community/notifications'
  const targetUrl = new URL(targetPath, self.location.origin).href

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus()
          if ('navigate' in client) {
            return client.navigate(targetUrl)
          }
          return client
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl)
      }
      return undefined
    }),
  )
})
