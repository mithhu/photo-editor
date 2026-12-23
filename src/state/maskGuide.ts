/**
 * Which local adjustment mask is being edited, so that its outline can be shown
 * on the photo. Not part of the edits: it is never saved, undone or exported.
 */
import { useSyncExternalStore } from 'react'
import type { Mask } from '../components/MaskPanel'

let active: string | null = null
const listeners = new Set<() => void>()

/** Masks of very old projects have no id */
export const maskKey = (mask: Mask, index: number): string => String(mask.id ?? index)

export function setActiveMask(key: string | null): void {
  if (key === active) return
  active = key
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useActiveMask(): string | null {
  return useSyncExternalStore(subscribe, () => active)
}
