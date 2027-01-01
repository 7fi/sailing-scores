/**
 * Shows the team hub's notifications, also while the site is closed. The server sends a PushNotice
 * (shared/types/push.ts) from server/utils/push.ts. It caches nothing and doesn't touch the site's requests.
 */
const LINES = 4

self.addEventListener('install', () => self.skipWaiting())

// One at a time, or two that arrive together would each add to what was there before both.
let showing = Promise.resolve()
self.addEventListener('push', (event) => {
  showing = showing.catch(() => {}).then(() => show(event.data?.json()))
  event.waitUntil(showing)
})

/**
 * A notification takes the place of the one with its tag. A chat's has its last few messages (`stack`). Every push has
 * to show something: Safari turns notifications off for sites that don't.
 */
async function show(notice) {
  if (!notice) return self.registration.showNotification('Team Hub', { body: 'Something new in your team hub.', data: { url: '/hub' } })
  const shown = await self.registration.getNotifications({ tag: notice.tag })
  const lines = new Map(notice.stack ? shown.flatMap((n) => n.data?.lines ?? []) : [])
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
  // On the app's icon, until the hub is open and puts the unread messages there ([team].vue).
  await self.navigator.setAppBadge?.((await self.registration.getNotifications()).length).catch(() => {})
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(open(event.notification.data?.url ?? '/hub'))
})

/** The hub's lists and chats, where nobody is halfway through a form. */
const CAN_LEAVE = /^\/hub\/[^/]+(\/(chat|attendance|notifications)(\/\d*)?)?\/?$/

/** Uses a window that has the page open, or one that can go there. Any other may have something half filled in, so those are left alone. */
async function open(url) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const path = (w) => new URL(w.url).pathname
  const window = windows.find((w) => path(w) === url) ?? windows.find((w) => CAN_LEAVE.test(path(w)))
  if (!window) return self.clients.openWindow(url)
  await window.focus().catch(() => {})
  window.postMessage({ open: url })
}
