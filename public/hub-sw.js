/**
 * Shows the team hub's notifications, also while the site is closed. The server sends a PushNotice
 * (shared/types/push.ts) from server/utils/push.ts. It caches nothing and doesn't touch the site's requests.
 */
const LINES = 4

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('push', (event) => event.waitUntil(show(event.data?.json())))

/**
 * One notification for each channel, with its last few messages. Every push has to show something: Safari
 * turns notifications off for sites that don't.
 */
async function show(notice) {
  if (!notice) return self.registration.showNotification('Team Hub', { body: 'Something new in your team hub.', data: { url: '/hub' } })
  const shown = await self.registration.getNotifications({ tag: notice.tag })
  const lines = new Map(shown.flatMap((n) => n.data?.lines ?? []))
  lines.set(notice.order, notice.body)
  const last = [...lines].sort(([a], [b]) => a - b).slice(-LINES)
  for (const n of shown) n.close()
  await self.registration.showNotification(notice.title, {
    body: last.map(([, body]) => body).join('\n'),
    tag: notice.tag,
    renotify: true,
    icon: '/hub-icons/icon-192.png',
    badge: '/hub-icons/badge-96.png',
    data: { url: notice.url, lines: last },
  })
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(open(event.notification.data?.url ?? '/hub'))
})

/** Uses a window that has a chat open. Any other may have something half filled in, so those are left alone. */
async function open(url) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const path = (w) => new URL(w.url).pathname
  const window = windows.find((w) => path(w) === url) ?? windows.find((w) => /^\/hub\/[^/]+\/chat(\/|$)/.test(path(w)))
  if (!window) return self.clients.openWindow(url)
  await window.focus().catch(() => {})
  window.postMessage({ open: url })
}
