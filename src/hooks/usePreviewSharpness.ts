import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Layout } from '../render/layout'
import { getRenderLimits } from '../render/limits'
import { isWorthRedrawing, previewRatio, ratioWhileEditing, type DrawCost } from '../render/previewSharpness'

/** How long zooming or editing must pause before the preview is drawn again in more detail */
const SETTLE_MS = 200

export interface PreviewSharpness {
  /** Canvas pixels per layout pixel for the frame about to be drawn */
  choose: (layout: Layout, screenRatio: number, slowEffects: boolean, rebuildsBase: boolean) => number
  /** The next frame only shows finished work, so it is no reason to draw faster */
  keep: () => void
  /** Report when parts of a frame started and ended */
  measure: (part: keyof DrawCost, start: number, end: number) => void
  /** Ratio of the last frame */
  current: () => number
}

/** Decides how finely to draw the preview: in detail once zoomed and still, quickly while something moves. */
export function usePreviewSharpness(zoom: number, redrawRef: RefObject<(() => void) | null>): PreviewSharpness {
  const zoomRef = useRef<number>(zoom)
  const screenRef = useRef<number>(0)
  const shownRef = useRef<number>(0)
  const nextRef = useRef<'edit' | 'settled' | 'finished'>('edit')
  const costRef = useRef<DrawCost>({ base: 0, overlays: 0 })
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const settle = useCallback(() => {
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = undefined
      nextRef.current = 'settled'
      redrawRef.current?.()
    }, SETTLE_MS)
  }, [redrawRef])

  useEffect(() => {
    zoomRef.current = zoom
    if (zoom > 1 || shownRef.current > screenRef.current) settle()
  }, [zoom, settle])

  useEffect(() => () => clearTimeout(timerRef.current), [])

  return useMemo(() => ({
    choose: (layout, screenRatio, slowEffects, rebuildsBase) => {
      const reason = nextRef.current
      nextRef.current = 'edit'
      const ratioAt = (z: number): number => previewRatio(layout, z, screenRatio, getRenderLimits(), slowEffects)
      if (screenRef.current !== screenRatio) shownRef.current = screenRatio
      screenRef.current = screenRatio
      const wanted = ratioAt(zoomRef.current)
      let ratio = Math.min(shownRef.current, ratioAt(Infinity))
      if (reason === 'settled') {
        if (isWorthRedrawing(ratio, wanted, screenRatio)) ratio = wanted
      } else {
        if (reason === 'edit') ratio = ratioWhileEditing(ratio, screenRatio, costRef.current, rebuildsBase)
        if (isWorthRedrawing(ratio, wanted, screenRatio)) settle()
      }
      shownRef.current = ratio
      return ratio
    },
    keep: () => { nextRef.current = 'finished' },
    measure: (part, start, end) => {
      // Count the pause from the end of the frame, or a slow one would use it up in the middle of a drag
      if (timerRef.current !== undefined) settle()
      if (shownRef.current <= screenRef.current) return
      costRef.current[part] = end - start
      if (part === 'overlays') return
      // Drawing goes on in the graphics card after the calls return, and holds up the next frames
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const frames = performance.now() - start
        if (frames > 100) costRef.current.base = Math.max(costRef.current.base, frames)
      }))
    },
    current: () => shownRef.current || window.devicePixelRatio || 1,
  }), [settle])
}
