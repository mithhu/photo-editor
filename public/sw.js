const CACHE_NAME = 'photosai-v14'
/** Large files with a version in their path. Kept when the app updates. */
const MODEL_CACHE = 'photosai-models'
const MODEL_PATH = '/mediapipe/'
const STATIC_ASSETS = ['/', '/index.html', '/favicon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  )
  // Don't skipWaiting here: taking over reloads open tabs, which would interrupt
  // someone mid-edit. The app shows an "Update Now" button instead.
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== MODEL_CACHE).map((k) => caches.delete(k)))
    )
  )
  self.clients.claim()
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

function isModelRequest(url) {
  return (
    url.includes('reiinakano.github.io') ||
    url.includes('tfjs-models') ||
    url.includes('model.json') ||
    url.endsWith('.bin')
  )
}

async function fromModelCache(request) {
  const cache = await caches.open(MODEL_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  // Some hosts answer a missing file with the app's own page.
  if (response.ok && !response.headers.get('content-type')?.includes('text/html')) {
    const folder = request.url.slice(0, request.url.lastIndexOf('/'))
    const outdated = (await cache.keys()).filter((k) => !k.url.startsWith(folder))
    await Promise.all(outdated.map((k) => cache.delete(k)))
    // A full disk must not stop the model from loading.
    cache.put(request, response.clone()).catch(() => undefined)
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin === self.location.origin && url.pathname.startsWith(MODEL_PATH)) {
    event.respondWith(fromModelCache(request))
    return
  }

  if (isModelRequest(request.url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached
        return fetch(request).then((response) => {
          if (response.ok) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return response
        })
      })
    )
    return
  }

  if (request.url.includes('/api/') || request.url.includes('.wasm')) return

  // Navigation requests (HTML pages): always go network-first so deploys aren't stale
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return response
        })
        .catch(() => caches.match(request))
    )
    return
  }

  // Other assets: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return response
        })
        .catch(() => cached)
      return cached || fetchPromise
    })
  )
})
