import type { Engine } from '../engine/engine'
import { denoisePixels, denoiseRadius } from './denoisePixels'

/** Rows per step, so that progress shows and the engine needs little memory */
const STEP = 128

/** Rows `from` to `to` with less noise. The other rows of `src` are only looked at. */
export function denoiseRows(
  src: Uint8ClampedArray,
  width: number,
  from: number,
  to: number,
  strength: number,
  engine: Engine | null,
  onRows?: (count: number) => void,
): Uint8ClampedArray<ArrayBuffer> {
  const radius = denoiseRadius(strength)
  const height = src.length / 4 / width
  const out = new Uint8ClampedArray((to - from) * width * 4)
  for (let row = from; row < to; row += STEP) {
    const end = Math.min(to, row + STEP)
    const top = Math.max(0, row - radius)
    const near = src.subarray(top * width * 4, Math.min(height, end + radius) * width * 4)
    const into = out.subarray((row - from) * width * 4, (end - from) * width * 4)
    if (engine) engine.denoise(near, width, row - top, end - top, strength, into)
    else into.set(denoisePixels(near, width, near.length / 4 / width, strength, row - top, end - top))
    onRows?.(end - row)
  }
  return out
}
