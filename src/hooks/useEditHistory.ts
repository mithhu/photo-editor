import { useState, useRef, useCallback, useEffect } from 'react'
import {
  applyEdit, createHistory, endGroup, redoStep, replacePhoto, resetAll, undoStep,
  type ApplyOptions, type EditHistory, type EditStateUpdater,
} from '../state/history'
import type { EditState, RetouchOp } from '../types'

export type { ApplyOptions } from '../state/history'

const SLIDER_BURST_MS = 500

export interface UseEditHistoryReturn {
  imageSrc: string | null
  /** The photo as opened, before any AI tool replaced it */
  originalImageSrc: string | null
  editState: EditState
  applyChange: (updater: EditStateUpdater, options?: ApplyOptions) => void
  applySliderChange: (key: string, value: number) => void
  applyNestedSliderChange: (updater: EditStateUpdater) => void
  /**
   * Swap in an AI-edited version of the open photo, as one undo step. `baked` is the
   * retouching it already contains. False when it no longer fits and was not used.
   */
  replaceImage: (src: string, baked?: readonly RetouchOp[]) => boolean
  /** Open a photo (or close it with null) with a fresh history */
  openImage: (src: string | null, original?: string | null, editState?: EditState) => void
  undo: () => void
  redo: () => void
  /** Remove every edit, including photo changes by AI tools, as one undo step */
  reset: () => void
  canUndo: boolean
  canRedo: boolean
  historyIndex: number
  historyLength: number
}

export function useEditHistory(initialState: EditState): UseEditHistoryReturn {
  const [history, setHistory] = useState<EditHistory>(() => createHistory(initialState))
  // The ref is the latest history, so several changes in one tick build on each other
  const historyRef = useRef<EditHistory>(history)
  const lastSliderRef = useRef<number>(0)

  // Count a burst from when the last tick finished drawing, or slow renders would split one drag
  useEffect(() => {
    if (history.group) lastSliderRef.current = performance.now()
  }, [history])

  const update = useCallback((change: (history: EditHistory) => EditHistory) => {
    historyRef.current = change(historyRef.current)
    setHistory(historyRef.current)
  }, [])

  const applyChange = useCallback((updater: EditStateUpdater, options?: ApplyOptions) => {
    update((h) => applyEdit(h, updater, options))
  }, [update])

  const applyInBurst = useCallback((updater: EditStateUpdater, coalesce: string) => {
    const now = performance.now()
    const continues = now - lastSliderRef.current < SLIDER_BURST_MS
    lastSliderRef.current = now
    update((h) => applyEdit(continues ? h : endGroup(h), updater, { coalesce }))
  }, [update])

  const applySliderChange = useCallback((key: string, value: number) => {
    applyInBurst({ [key]: value }, `slider-${key}`)
  }, [applyInBurst])

  const applyNestedSliderChange = useCallback((updater: EditStateUpdater) => {
    applyInBurst(updater, 'nested-slider')
  }, [applyInBurst])

  const { originalImageSrc } = history
  const replaceImage = useCallback((src: string, baked?: readonly RetouchOp[]): boolean => {
    // AI tools take a while: drop the result if another photo was opened meanwhile
    const replaced = historyRef.current.originalImageSrc === originalImageSrc ? replacePhoto(historyRef.current, src, baked) : null
    if (replaced) update(() => replaced)
    return replaced !== null
  }, [update, originalImageSrc])

  const openImage = useCallback((src: string | null, original: string | null = src, editState: EditState = initialState) => {
    update(() => createHistory(editState, src, original))
  }, [update, initialState])

  const undo = useCallback(() => update(undoStep), [update])
  const redo = useCallback(() => update(redoStep), [update])

  const reset = useCallback(() => {
    update((h) => resetAll(h, initialState))
  }, [update, initialState])

  return {
    imageSrc: history.present.imageSrc,
    originalImageSrc,
    editState: history.present.editState,
    applyChange,
    applySliderChange,
    applyNestedSliderChange,
    replaceImage,
    openImage,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    historyIndex: history.past.length,
    historyLength: history.past.length + 1 + history.future.length,
  }
}
