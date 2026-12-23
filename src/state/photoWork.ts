/** Slow work that will change the open photo when it finishes. Saving the photo should wait for it. */
import { useSyncExternalStore } from 'react'
import { aiJobs } from './aiJobs'

let removing = false
const listeners = new Set<() => void>()

/** Object removal runs in the canvas, which reports it here */
export function setRemoving(value: boolean): void {
  if (value === removing) return
  removing = value
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const unsubscribe = aiJobs.subscribe(listener)
  return () => {
    listeners.delete(listener)
    unsubscribe()
  }
}

export function getPhotoWork(): 'removal' | 'ai-tool' | null {
  if (removing) return 'removal'
  return aiJobs.getState().running ? 'ai-tool' : null
}

export function usePhotoWork(): 'removal' | 'ai-tool' | null {
  return useSyncExternalStore(subscribe, getPhotoWork)
}
