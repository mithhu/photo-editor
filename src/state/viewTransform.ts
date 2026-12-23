/**
 * Zoom and pan of the preview. The photo is drawn with
 * `scale(zoom) translate(panX, panY)` around its centre, so pan is in unzoomed
 * pixels. Offsets are screen pixels from the centre of the unmoved photo.
 */
import type { Point, Size } from '../render/layout'

export interface View { zoom: number; panX: number; panY: number }

export const FIT_VIEW: View = { zoom: 1, panX: 0, panY: 0 }

const MIN_ZOOM = 0.5
const MAX_ZOOM = 4

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

/** Any part of the photo may reach the middle, but it can't be lost off screen. At fit size and below it stays centred. */
function keepInReach(view: View, photo: Size): View {
  const freedom = clamp((view.zoom - 1) * 4, 0, 1) / 2
  return {
    zoom: view.zoom,
    panX: clamp(view.panX, -photo.w * freedom, photo.w * freedom),
    panY: clamp(view.panY, -photo.h * freedom, photo.h * freedom),
  }
}

/** Zoom while keeping the spot under `at` where it is */
export function zoomAt(view: View, zoom: number, at: Point, photo: Size): View {
  const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM)
  // Lands exactly on fit size, which stepping by a factor would miss
  const snapped = Math.abs(next - 1) < 0.005 ? 1 : next
  return keepInReach({
    zoom: snapped,
    panX: view.panX + at.x / snapped - at.x / view.zoom,
    panY: view.panY + at.y / snapped - at.y / view.zoom,
  }, photo)
}

export function panBy(view: View, dx: number, dy: number, photo: Size): View {
  return keepInReach({ zoom: view.zoom, panX: view.panX + dx / view.zoom, panY: view.panY + dy / view.zoom }, photo)
}

export function isFitted(view: View): boolean {
  return view.zoom === 1 && view.panX === 0 && view.panY === 0
}

const PIXELS_PER_LINE = 16
const PIXELS_PER_PAGE = 400

/**
 * Zoom factor for one wheel event, in proportion to how far it scrolled: a mouse
 * notch is one event of about 100px, a trackpad sends dozens of a few px each.
 * Browsers report a trackpad pinch as a wheel event with ctrlKey and small deltas.
 */
export function wheelZoomFactor(e: { deltaY: number; deltaMode: number; ctrlKey: boolean }): number {
  const unit = e.deltaMode === 1 ? PIXELS_PER_LINE : e.deltaMode === 2 ? PIXELS_PER_PAGE : 1
  const pixels = e.deltaY * unit
  return Math.exp(-(e.ctrlKey ? clamp(pixels, -20, 20) * 0.01 : clamp(pixels, -200, 200) * 0.0015))
}
