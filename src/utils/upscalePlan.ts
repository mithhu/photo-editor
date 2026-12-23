/** Decides whether a photo can be upscaled, and how to cut it into pieces. No browser APIs, so it can be tested. */
import type { RenderLimits, Size } from '../render/layout'

export const UPSCALE_FACTOR = 2
/** The result is held in memory several times while it is saved; more than this can crash a tab */
const MAX_RESULT_PIXELS = 64_000_000

export function describeUpscaleLimit(photo: Size, limits: RenderLimits): string | null {
  const w = photo.w * UPSCALE_FACTOR, h = photo.h * UPSCALE_FACTOR
  const maxPixels = Math.min(limits.maxPixels, MAX_RESULT_PIXELS)
  if (w * h <= maxPixels && Math.max(w, h) <= limits.maxDimension) return null
  return `This photo is already large (${photo.w}×${photo.h}). Doubling it would be more than this device can handle, so it was left as it is.`
}

export interface Tile {
  /** Part of the photo given to the model */
  x: number
  y: number
  w: number
  h: number
  /** Part of that worth keeping; the model is less accurate at the edges */
  keepX: number
  keepY: number
  keepW: number
  keepH: number
}

interface Span { start: number; length: number; keep: number; keepLength: number }

/** Equal pieces wherever the photo is large enough, as every new size makes the model slower to start. */
function cut(total: number, size: number, overlap: number): Span[] {
  const length = Math.min(size, total)
  const spans: Span[] = []
  for (let keep = 0; keep < total;) {
    const start = Math.max(0, Math.min(keep - overlap, total - length))
    const end = start + length === total ? total : start + length - overlap
    spans.push({ start, length, keep, keepLength: end - keep })
    keep = end
  }
  return spans
}

export function cutIntoTiles(photo: Size, size: number, overlap: number): Tile[] {
  const columns = cut(photo.w, size, overlap)
  return cut(photo.h, size, overlap).flatMap((row) => columns.map((column) => ({
    x: column.start, y: row.start, w: column.length, h: row.length,
    keepX: column.keep, keepY: row.keep, keepW: column.keepLength, keepH: row.keepLength,
  })))
}

export function describeTimeLeft(ms: number): string {
  const seconds = Math.ceil(ms / 1000)
  if (seconds < 10) return 'a few seconds left'
  if (seconds < 60) return `about ${Math.ceil(seconds / 10) * 10} seconds left`
  const minutes = Math.ceil(seconds / 60)
  return `about ${minutes} minute${minutes === 1 ? '' : 's'} left`
}
