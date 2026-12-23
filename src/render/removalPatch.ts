/** Stores a removed object as only the pixels that changed, and draws them back. */
import type { RemoveOp } from '../types'

export interface PackedPatch {
  /** Where the patch sits in the picture it was cut from */
  x: number
  y: number
  width: number
  height: number
  runs: ArrayBuffer
  pixels: ArrayBuffer
}

/** Levels out of 255 */
const CLEARLY_DIFFERENT = 12

/** Keep only the pixels marked in `changed`. Returns null when there are none. */
export function packPatch(data: Uint8ClampedArray, changed: Uint8Array, w: number, h: number): PackedPatch | null {
  let left = w, top = h, right = -1, bottom = -1, total = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!changed[y * w + x]) continue
      total++
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  if (!total) return null
  const pixels = new Uint8ClampedArray(total * 4)
  const runs: number[] = []
  let gap = 0, length = 0, at = 0
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const p = y * w + x
      if (changed[p]) {
        length++
        pixels.set(data.subarray(p * 4, p * 4 + 4), at)
        at += 4
        continue
      }
      if (length) {
        runs.push(gap, length)
        gap = 0
        length = 0
      }
      gap++
    }
  }
  runs.push(gap, length)
  return { x: left, y: top, width: right - left + 1, height: bottom - top + 1, runs: Uint32Array.from(runs).buffer, pixels: pixels.buffer }
}

/** Write the patch into RGBA `target`, which has the patch's own size. */
export function unpackPatch({ runs, pixels }: Pick<PackedPatch, 'runs' | 'pixels'>, target: Uint8ClampedArray): void {
  const pairs = new Uint32Array(runs)
  const source = new Uint8ClampedArray(pixels)
  let to = 0, from = 0
  for (let i = 0; i < pairs.length; i += 2) {
    to += pairs[i] * 4
    const size = pairs[i + 1] * 4
    target.set(source.subarray(from, from + size), to)
    to += size
    from += size
  }
}

/** How many pixels look clearly different. `before` is the same area without the patch. */
export function countChanged({ width, height, runs, pixels }: Pick<PackedPatch, 'width' | 'height' | 'runs' | 'pixels'>, before: Uint8ClampedArray): number {
  const after = before.slice(0, width * height * 4)
  unpackPatch({ runs, pixels }, after)
  let count = 0
  for (let i = 0; i < after.length; i += 4) {
    let most = 0
    for (let c = i; c < i + 4; c++) most = Math.max(most, Math.abs(after[c] - before[c]))
    if (most > CLEARLY_DIFFERENT) count++
  }
  return count
}

export function toRemoveOp(patch: PackedPatch, offset: { x: number; y: number }, photo: { w: number; h: number }): RemoveOp {
  return {
    type: 'remove',
    x: (patch.x + offset.x) / photo.w,
    y: (patch.y + offset.y) / photo.h,
    w: patch.width / photo.w,
    h: patch.height / photo.h,
    width: patch.width,
    height: patch.height,
    runs: patch.runs,
    pixels: patch.pixels,
  }
}

export function applyRemoval(canvas: HTMLCanvasElement, op: RemoveOp): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const x = Math.round(op.x * canvas.width), y = Math.round(op.y * canvas.height)
  const w = Math.max(1, Math.round(op.w * canvas.width)), h = Math.max(1, Math.round(op.h * canvas.height))
  if (w === op.width && h === op.height) {
    const area = ctx.getImageData(x, y, w, h)
    unpackPatch(op, area.data)
    ctx.putImageData(area, x, y)
    return
  }
  // The photo is drawn at another size than when this was made: scale the patch to fit.
  const patch = document.createElement('canvas')
  patch.width = op.width
  patch.height = op.height
  const pctx = patch.getContext('2d', { willReadFrequently: true })!
  pctx.drawImage(canvas, x, y, w, h, 0, 0, op.width, op.height)
  const area = pctx.getImageData(0, 0, op.width, op.height)
  unpackPatch(op, area.data)
  pctx.putImageData(area, 0, 0)
  ctx.clearRect(x, y, w, h)
  ctx.drawImage(patch, x, y, w, h)
}
