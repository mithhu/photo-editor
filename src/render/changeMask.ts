/**
 * Face effects may run on a reduced copy of the face. Keeping only the pixels
 * they changed lets everything else stay at the photo's full resolution.
 */
import type { EffectScale } from '../utils/effectScale'

/** Smaller differences are rounding noise */
const THRESHOLD = 2
/** Pixels kept fully covered around a change, then faded out, so there are no seams. Scaled with the photo. */
const GROW = 2
const FEATHER = 3

/** Extend set pixels by `radius` in both directions along lines of `length` pixels. */
function growLines(mask: Uint8Array, lines: number, length: number, lineStep: number, step: number, radius: number): void {
  const nearest = new Int32Array(length)
  for (let line = 0; line < lines; line++) {
    const start = line * lineStep
    let last = -Infinity
    for (let i = 0; i < length; i++) {
      if (mask[start + i * step]) last = i
      nearest[i] = Math.min(radius + 1, i - last)
    }
    last = Infinity
    for (let i = length - 1; i >= 0; i--) {
      const at = start + i * step
      if (mask[at]) last = i
      mask[at] = Math.min(nearest[i], last - i) <= radius ? 1 : 0
    }
  }
}

function grow(mask: Uint8Array, width: number, height: number, radius: number): void {
  growLines(mask, height, width, width, 1, radius)
  growLines(mask, width, height, 1, width, radius)
}

/** Pixels outside the image count as set, so changes may touch the border. */
function shrink(mask: Uint8Array, width: number, height: number, radius: number): void {
  for (let i = 0; i < mask.length; i++) mask[i] ^= 1
  grow(mask, width, height, radius)
  for (let i = 0; i < mask.length; i++) mask[i] ^= 1
}

function blurLines(values: Float32Array, lines: number, length: number, lineStep: number, step: number, radius: number): void {
  const line = new Float32Array(length)
  const at = (i: number): number => line[Math.max(0, Math.min(length - 1, i))]
  for (let l = 0; l < lines; l++) {
    const start = l * lineStep
    for (let i = 0; i < length; i++) line[i] = values[start + i * step]
    let sum = 0
    for (let i = -radius; i <= radius; i++) sum += at(i)
    for (let i = 0; i < length; i++) {
      values[start + i * step] = sum / (radius * 2 + 1)
      sum += at(i + radius + 1) - at(i - radius)
    }
  }
}

/** How far apart changes can be and still count as one, at the size effects are tuned for */
function gapSize({ photoWidth, photoHeight }: EffectScale): number {
  return Math.max(GROW + FEATHER, Math.round(Math.max(photoWidth, photoHeight) * 0.012))
}

/** Unchanged pixels needed around the effects so that the mask can fade out, in photo pixels reduced as in EffectScale */
export function maskMargin(scale: EffectScale): number {
  return GROW + FEATHER * 2 + gapSize(scale) + 2
}

/**
 * Rewrite the alpha of `after` so that it can be blended into the original photo:
 * covered where it differs from `before`, transparent elsewhere. Both are RGBA.
 *
 * On a cut-out the result can have less in it than the photo, such as the old
 * outline of a slimmed face. Then this returns what to take away first, as RGBA
 * pixels; for solid photos, drawing `after` on top is enough and it returns null.
 */
export function writeChangeMask(
  before: Uint8ClampedArray,
  after: Uint8ClampedArray,
  width: number,
  height: number,
  scale: EffectScale = { unit: 1, photoWidth: width, photoHeight: height },
): Uint8ClampedArray | null {
  const mask = new Uint8Array(width * height)
  let solid = true
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    if (before[i + 3] < 255) solid = false
    for (let c = 0; c < 4; c++) {
      if (Math.abs(after[i + c] - before[i + c]) >= THRESHOLD) mask[p] = 1
    }
  }

  // Growing further than needed and shrinking back closes small gaps. Otherwise
  // the unmoved photo would show through inside a reshaped area.
  const feather = Math.max(1, Math.round(FEATHER * scale.unit))
  const gap = Math.round(gapSize(scale) * scale.unit)
  grow(mask, width, height, Math.round(GROW * scale.unit) + feather + gap)
  shrink(mask, width, height, gap)
  const cover = Float32Array.from(mask)
  blurLines(cover, height, width, width, 1, feather)
  blurLines(cover, width, height, 1, width, feather)

  const remove = solid ? null : new Uint8ClampedArray(after.length)
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4 + 3
    if (remove) remove[i] = Math.round(255 * cover[p])
    after[i] = Math.round(after[i] * cover[p])
  }
  return remove
}
