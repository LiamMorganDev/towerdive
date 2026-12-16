// towerdive service worker: precaches shell/offline page, caches static assets, Riot art, and recently visited pages.
const VERSION = 'v1'
const STATIC_CACHE = `td-static-${VERSION}`
const ART_CACHE = `td-art-${VERSION}`
const PAGES_CACHE = `td-pages-${VERSION}`
const KNOWN_CACHES = new Set([STATIC_CACHE, ART_CACHE, PAGES_CACHE])

const PRECACHE_URLS = [
  '/offline.html',
  '/site.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
]

const MAX_ART_ENTRIES = 250
const MAX_PAGE_ENTRIES = 40

const ART_HOSTS = new Set(['ddragon.leagueoflegends.com', 'raw.communitydragon.org'])
const CACHEABLE_PAGE_PREFIXES = ['/champions', '/tier-list', '/items', '/runes', '/profile/']

function isCacheablePagePath(pathname) {
  if (pathname === '/') return true
  return CACHEABLE_PAGE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p))
}

function isStaticAsset(pathname) {
  if (pathname.startsWith('/assets/') || pathname.startsWith('/icons/')) return true
  if (pathname === '/apple-touch-icon.png' || pathname === '/favicon.ico' || pathname === '/favicon.svg') return true
  return /\.woff2$/i.test(pathname)
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  if (keys.length <= maxEntries) return
  await Promise.all(keys.slice(0, keys.length - maxEntries).map((k) => cache.delete(k)))
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_URLS)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !KNOWN_CACHES.has(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return

  const sameOrigin = url.origin === self.location.origin

  // Production OAuth callbacks under /api must let the browser handle towerdive:// redirects.
  if (
    sameOrigin &&
    (url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/admin') ||
      url.pathname.startsWith('/download') ||
      url.pathname.startsWith('/_server'))
  ) {
    return
  }

  // 1. HTML navigations: network-first (fresh stats & auth), cached fallback for visited public pages, else offline.html.
  if (sameOrigin && request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          if (response.ok && isCacheablePagePath(url.pathname)) {
            const copy = response.clone()
            event.waitUntil(
              caches
                .open(PAGES_CACHE)
                .then((c) => c.put(request, copy))
                .then(() => trimCache(PAGES_CACHE, MAX_PAGE_ENTRIES)),
            )
          }
          return response
        } catch {
          const cached = await caches.match(request)
          if (cached) return cached
          const offline = await caches.match('/offline.html')
          return offline ?? new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
        }
      })(),
    )
    return
  }

  // 2. Same-origin static assets (hashed JS/CSS, fonts, icons): cache-first.
  if (sameOrigin && isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone()
              event.waitUntil(caches.open(STATIC_CACHE).then((c) => c.put(request, copy)))
            }
            return response
          }),
      ),
    )
    return
  }

  // 3. Riot Data Dragon / CommunityDragon static art: cache-first with entry cap.
  if (ART_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok || response.type === 'opaque') {
              const copy = response.clone()
              event.waitUntil(
                caches
                  .open(ART_CACHE)
                  .then((c) => c.put(request, copy))
                  .then(() => trimCache(ART_CACHE, MAX_ART_ENTRIES)),
              )
            }
            return response
          }),
      ),
    )
  }
})
