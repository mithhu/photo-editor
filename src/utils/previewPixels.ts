import type { Size } from '../render/layout'

/**
 * The preview has more pixels while zoomed in. Tools that measure it read a
 * copy at its usual size, so they are as quick and give the same answer.
 */
export function previewAtUsualSize(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const usual = canvas.offsetWidth * (window.devicePixelRatio || 1)
  const fit = Math.min(1, usual > 0 ? usual / canvas.width : 1)
  if (fit > 0.99) return canvas
  const copy = document.createElement('canvas')
  copy.width = Math.max(1, Math.round(canvas.width * fit))
  copy.height = Math.max(1, Math.round(canvas.height * fit))
  const ctx = copy.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, copy.width, copy.height)
  return copy
}

/** Size of the preview in layout pixels, the unit of text and brush sizes. Small photos are shown larger than this. */
export function previewLayoutSize(canvas: HTMLCanvasElement): Size {
  const enlarged = Number(canvas.dataset.enlarged) || 1
  return { w: canvas.offsetWidth / enlarged, h: canvas.offsetHeight / enlarged }
}
