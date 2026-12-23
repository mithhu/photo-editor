import { getMaxTextureSize } from '../utils/webglRenderer'
import type { RenderLimits } from './layout'

export function getRenderLimits(): RenderLimits {
  const ua = navigator.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  // iOS Safari returns blank canvases above roughly 16.7 megapixels.
  return { maxDimension: getMaxTextureSize(), maxPixels: isIOS ? 16_777_216 : 100_000_000 }
}
