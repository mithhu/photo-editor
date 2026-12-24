import type { RenderLimits } from './layout'

/** Longest canvas side that works in every browser. The graphics card may take less: see gradeTiles.ts. */
const MAX_DIMENSION = 16_384

export function isIOS(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

export function getRenderLimits(): RenderLimits {
  // iOS Safari returns blank canvases above roughly 16.7 megapixels.
  return { maxDimension: MAX_DIMENSION, maxPixels: isIOS() ? 16_777_216 : 100_000_000 }
}
