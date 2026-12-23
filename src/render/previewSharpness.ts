/**
 * How finely the preview is drawn. At fit size it matches the screen; zoomed in
 * it is drawn again with more of the photo's own detail once zooming stops.
 */
import type { Layout, RenderLimits } from './layout'

/** Oil paint and glitch run on the processor, so their previews stay smaller */
const PIXEL_BUDGET = 12_000_000
const SLOW_PIXEL_BUDGET = 4_000_000

/** Edits that take longer than this to draw feel sticky while dragging */
const SLOW_MS = 40

/** Canvas pixels per layout pixel worth having at this zoom. Never below the screen's own ratio. */
export function previewRatio(
  layout: Pick<Layout, 'width' | 'height' | 'scale'>,
  zoom: number,
  screenRatio: number,
  limits: RenderLimits,
  slowEffects: boolean,
): number {
  if (zoom <= 1) return screenRatio
  const budget = Math.min(slowEffects ? SLOW_PIXEL_BUDGET : PIXEL_BUDGET, limits.maxPixels / 3)
  return Math.max(screenRatio, Math.min(
    screenRatio * zoom,
    // The photo has no more detail than this
    1 / layout.scale,
    Math.sqrt(budget / (layout.width * layout.height)),
    limits.maxDimension / Math.max(layout.width, layout.height),
  ))
}

/** Drawing again is only worth it when it would show more, or save a lot of work */
export function isWorthRedrawing(current: number, wanted: number, screenRatio: number): boolean {
  if (current === wanted) return false
  return wanted > current * 1.05 || wanted === screenRatio || wanted < current / 2
}

export interface DrawCost { base: number; overlays: number }

/** The ratio for the next frame of an edit: as shown, unless that would make dragging sticky */
export function ratioWhileEditing(current: number, screenRatio: number, cost: DrawCost, rebuildsBase: boolean): number {
  const expected = cost.overlays + (rebuildsBase ? cost.base : 0)
  return current > screenRatio && expected > SLOW_MS ? screenRatio : current
}
