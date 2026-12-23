import type { RetouchOp } from '../types'
import { canvasToDataUrl, drawPhoto, loadPhoto } from '../utils/photoCanvas'
import { applyRetouchOp } from './retouch'

/** The photo with its retouching applied, as a new photo. Rejects if it is too large for this device. */
export async function bakeRetouch(src: string, ops: readonly RetouchOp[]): Promise<string> {
  if (ops.length === 0) return src
  // Not getRetouchedSource: that would push the preview's copy out of its cache
  const canvas = drawPhoto(await loadPhoto(src))
  ops.forEach((op) => applyRetouchOp(canvas, op))
  return canvasToDataUrl(canvas)
}

/** The same for a cut-out. Its outline stays, so nothing of the old background comes along. */
export async function bakeRetouchIntoCutout(src: string, ops: readonly RetouchOp[]): Promise<string> {
  if (ops.length === 0) return src
  const img = await loadPhoto(src)
  const canvas = drawPhoto(img)
  ops.forEach((op) => applyRetouchOp(canvas, op))
  const ctx = canvas.getContext('2d')!
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(img, 0, 0)
  return canvasToDataUrl(canvas)
}
