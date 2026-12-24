import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

/** The part of the address after #, for pages that can be linked to */
export const useHash = (): string => useSyncExternalStore(subscribe, () => window.location.hash)
