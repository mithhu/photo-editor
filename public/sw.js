/**
 * Keeps the app working offline. The two lists below are filled in by the build
 * (scripts/offline-files.js), so every deploy that changes a file changes this one.
 *
 * A new version takes over at once, but never reloads or breaks an open tab: tabs
 * are told about it, and each version's files stay until its last tab is closed.
 */
const APP = { version: '', script: '', files: [], onUse: [], models: [] }

const CACHE_PREFIX = 'photosai-app-'
const APP_CACHE = CACHE_PREFIX + APP.version
/** AI models and engines, stored when a tool first needs them. Their addresses contain a version. */
const MODEL_CACHE = 'photosai-models'
/** Caches of the service worker before this one. Its tabs reload themselves when a new one takes over. */
const OLD_CACHE = /^photosai-v\d+$/

/** Servers can say that the answer varies with headers. For these files it doesn't. */
const match = (request, cacheName) => caches.match(request, { cacheName, ignoreVary: true })

const isFolderOf = (folder) => (url) => url.startsWith(new URL(folder, self.location.origin).href)
const isModel = (url) => APP.models.some((folder) => isFolderOf(folder)(url))

async function fetchPage() {
  const response = await fetch('/', { cache: 'no-cache' })
  if (!response.ok) throw new Error(`The page could not be loaded (${response.status})`)
  // During a deploy this could be the page of another version
  if (!(await response.clone().text()).includes(APP.script)) throw new Error('The page belongs to another version')
  return response
}

async function install() {
  const cache = await caches.open(APP_CACHE)
  await cache.put('/', await fetchPage())
  // File names contain a hash of their contents, so copies from earlier versions are as good
  const missing = []
  for (const file of APP.files) {
    const known = await match(file)
    if (known) await cache.put(file, known)
    else missing.push(file)
  }
  await cache.addAll(missing)
  for (const file of APP.onUse) {
    const known = await match(file)
    if (known) await cache.put(file, known)
  }
}

const hasOldTabs = async () => (await caches.keys()).some((name) => OLD_CACHE.test(name))

/** Delete the files of versions that no tab uses any more */
async function cleanUp() {
  // A version that is being installed is not in use yet
  if (self.registration.installing || self.registration.waiting) return
  const { held } = await self.navigator.locks.query()
  const inUse = held.map(({ name }) => name).filter((name) => name.startsWith('photosai-version:'))
    .map((name) => name.slice('photosai-version:'.length))
  for (const name of await caches.keys()) {
    if (OLD_CACHE.test(name)) await caches.delete(name)
    if (name === APP_CACHE || !name.startsWith(CACHE_PREFIX)) continue
    const cache = await caches.open(name)
    const used = await Promise.all(inUse.map((script) => cache.match(script, { ignoreVary: true })))
    if (!used.some(Boolean)) await caches.delete(name)
  }
  const models = await caches.open(MODEL_CACHE)
  for (const request of await models.keys()) if (!isModel(request.url)) await models.delete(request)
}

self.addEventListener('install', (event) => {
  event.waitUntil(install().then(async () => {
    if (!await hasOldTabs()) await self.skipWaiting()
  }))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await cleanUp()
    await self.clients.claim()
    const tabs = await self.clients.matchAll({ type: 'window' })
    tabs.forEach((tab) => tab.postMessage({ type: 'new-version', version: APP.script }))
  })())
})

self.addEventListener('message', (event) => {
  // Sent by "Update Now" in tabs from before this version
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
  if (event.data === 'ACTIVATE_IF_ALONE') {
    event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((tabs) => (tabs.length === 1 ? self.skipWaiting() : undefined)))
  }
})

/** From any cache, or the network. New answers go to `name`. */
async function cacheFirst(event, name) {
  const { request } = event
  const cached = await match(request)
  if (cached) return cached
  const response = await fetch(request)
  // Some hosts answer a missing file with the app's own page
  if (response.ok && !response.headers.get('content-type')?.includes('text/html')) {
    const copy = response.clone()
    // A full disk must not stop the file from loading
    event.waitUntil(caches.open(name).then((cache) => cache.put(request, copy)).catch(() => undefined))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  if (isModel(request.url)) {
    event.respondWith(cacheFirst(event, MODEL_CACHE))
    return
  }
  if (url.origin !== self.location.origin) return

  // Pages come from the network first, so a reload always gets the latest version
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await match('/', APP_CACHE)) ?? Response.error()))
    event.waitUntil(cleanUp())
    return
  }
  if (url.pathname.startsWith('/assets/') || APP.files.includes(url.pathname)) event.respondWith(cacheFirst(event, APP_CACHE))
})
