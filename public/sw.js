const CACHE_NAME = 'mapmemory-shell-v9'
const DATE_PLANNER_ENABLED = true
const APP_SHELL = [
  '/',
  '/index.html',
  '/site.webmanifest',
  '/favicon.ico',
  '/favicon-16.png',
  '/favicon-32.png',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/kiss-icon.png',
  '/kiss-badge.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((cacheName) => cacheName.startsWith('mapmemory-shell-') && cacheName !== CACHE_NAME)
            .map((cacheName) => caches.delete(cacheName)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event

  if (request.method !== 'GET') return

  const url = new URL(request.url)

  // Authenticated cloud responses must never enter the public app-shell cache.
  if (url.origin === location.origin && url.pathname.startsWith('/api/')) return
  if (url.origin === location.origin && url.pathname === '/sw.js') return

  // Installation metadata must refresh after a rename, even for existing users.
  if (url.origin === location.origin && url.pathname === '/site.webmanifest') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME)
      try {
        const response = await fetch(request, { cache: 'no-cache' })
        if (response.ok) {
          await cache.put('/site.webmanifest', response.clone())
          return response
        }
        return (await cache.match('/site.webmanifest')) || response
      } catch {
        return (await cache.match('/site.webmanifest')) || Response.error()
      }
    })())
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html')),
    )
    return
  }

  if (url.origin !== location.origin) return

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse

      return fetch(request).then((response) => {
        const responseCopy = response.clone()
        if (response.ok) caches.open(CACHE_NAME).then((cache) => {
          cache.put(request, responseCopy)
        })
        return response
      })
    }),
  )
})

self.addEventListener('push', (event) => {
  const incoming = readPushPayload(event)
  // Any already queued planner push must not reveal the surprise. Still display
  // a generic notification to comply with user-visible Web Push requirements.
  const payload = !DATE_PLANNER_ENABLED && incoming.type === 'date-updated'
    ? { title: 'MemoryMapp', body: 'Apri l’app per vedere gli aggiornamenti.', url: '/', type: 'app-updated' }
    : incoming

  event.waitUntil((async () => {
    await self.registration.showNotification(payload.title ?? 'ti aspetta un bacino🐙', {
      badge: payload.type === 'date-updated' || payload.type === 'app-updated' || payload.type === 'photo-updated' ? '/icon-192.png' : '/kiss-badge.png',
      body: payload.body ?? 'Apri MapMemory per riceverlo.',
      data: { kissId: payload.kissId, url: safePushUrl(payload.url) },
      icon: payload.type === 'date-updated' || payload.type === 'app-updated' || payload.type === 'photo-updated' ? '/icon-192.png' : '/kiss-icon.png',
      renotify: true,
      tag: payload.tag ?? 'mapmemory-kiss',
    })
    // Display first: a failed client lookup must never suppress the notification.
    const windows = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
    windows.forEach((client) => client.postMessage({
      kissId: payload.kissId,
      type: payload.type === 'photo-updated' ? 'photo-updated' : payload.type === 'date-updated' ? 'date-updated' : 'kiss-received',
    }))
  })())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const appUrl = safePushUrl(event.notification.data?.url)
    const windows = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })
    const appWindow = windows.find((client) => new URL(client.url).origin === self.location.origin)

    if (appWindow) {
      if (DATE_PLANNER_ENABLED && new URL(appUrl).hash.startsWith('#dates')) {
        appWindow.postMessage({ type: 'open-dates', url: appUrl })
      }
      if (new URL(appUrl).hash === '#memories') appWindow.postMessage({ type: 'open-memories' })
      await appWindow.focus()
      return
    }
    await self.clients.openWindow(appUrl)
  })())
})

function readPushPayload(event) {
  if (!event.data) return {}
  try {
    const value = event.data.json()
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(['title', 'body', 'tag', 'kissId', 'url', 'type']
      .filter((key) => typeof value[key] === 'string')
      .map((key) => [key, value[key]]))
  } catch {
    return { body: event.data.text() }
  }
}

function safePushUrl(value) {
  const root = new URL('/', self.location.origin)
  try {
    const url = new URL(value || '/', root)
    if (!DATE_PLANNER_ENABLED && url.hash.startsWith('#dates')) return root.href
    if (url.origin === root.origin && url.pathname === '/' && (!url.hash || url.hash === '#memories' || url.hash.startsWith('#dates'))) return url.href
  } catch { /* Ignore invalid notification targets. */ }
  return root.href
}
