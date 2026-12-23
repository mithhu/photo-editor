/**
 * Sets up public/sw.js, which keeps the app working offline, and notices when it
 * has fetched a newer version. Open tabs are never reloaded by themselves.
 */
import { useSyncExternalStore } from 'react'
import { shareLock } from '../state/tabLocks'

let updateReady = false
const listeners = new Set<() => void>()

/** This tab's own version: the name of its main script has a hash of all its code */
function ownVersion(): string {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')
  return script ? new URL(script.src).pathname : ''
}

export function startServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  // sw.js keeps the files of every version that is still open in some tab
  shareLock(`photosai-version:${ownVersion()}`)
  navigator.serviceWorker.addEventListener('message', ({ data }: MessageEvent<{ type?: string; version?: string }>) => {
    if (data?.type !== 'new-version' || data.version === ownVersion()) return
    updateReady = true
    listeners.forEach((listener) => listener())
  })
  // After loading, so that it doesn't slow down the first visit
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        // Tabs from before this file existed hold a new version back. This one doesn't need to.
        const activate = (): void => registration.waiting?.postMessage('ACTIVATE_IF_ALONE')
        activate()
        registration.installing?.addEventListener('statechange', activate)
        registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', activate))
      })
      .catch((error: unknown) => console.warn('[Offline] Could not set up:', error))
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** True once a newer version is ready; reloading the tab starts it */
export function useUpdateReady(): boolean {
  return useSyncExternalStore(subscribe, () => updateReady)
}
