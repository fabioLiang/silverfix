const CACHE_NAME = 'silverfix-cache-v1'
const PRECACHE_ASSETS = [
  './',
  './manifest.webmanifest',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
]

const STATIC_ASSET_RE = /\.(?:css|js|mjs|woff2?|svg|jpe?g|png|webp|webmanifest)$/i

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((oldKey) => caches.delete(oldKey)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

async function handleNavigateRequest(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response && response.ok && response.type === 'basic') {
      await cache.put(request, response.clone())
      await cache.put('./', response.clone())
    }
    return response
  } catch {
    const cachedPage = await cache.match(request)
    if (cachedPage) {
      return cachedPage
    }
    const cachedRoot = await cache.match('./')
    return cachedRoot || Response.error()
  }
}

async function handleStaticAssetRequest(event) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(event.request)

  const networkPromise = fetch(event.request)
    .then(async (response) => {
      if (response && response.ok && response.type === 'basic') {
        await cache.put(event.request, response.clone())
      }
      return response
    })
    .catch(() => undefined)

  if (cached) {
    event.waitUntil(networkPromise)
    return cached
  }

  const networkResponse = await networkPromise
  return networkResponse || Response.error()
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') {
    return
  }

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) {
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigateRequest(request))
    return
  }

  if (STATIC_ASSET_RE.test(url.pathname)) {
    event.respondWith(handleStaticAssetRequest(event))
  }
})
