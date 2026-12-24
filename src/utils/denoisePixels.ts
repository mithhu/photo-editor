/** How many pixels away noise reduction looks */
export const denoiseRadius = (strength: number): number => (strength < 0.3 ? 1 : strength < 0.7 ? 2 : 3)

/**
 * Fast bilateral-style denoise: averages each pixel with similar neighbours.
 * Works on raw RGBA pixels so it can run in a worker. engine/src/denoise.rs does the same, faster.
 */
export function denoisePixels(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  /** 0 to 1; how much of the smoothed photo to use */
  strength: number,
  /** Rows to work on. The others are only looked at. */
  from: number = 0,
  to: number = height,
): Uint8ClampedArray {
  const out = src.slice(from * width * 4, to * width * 4)
  const shift = from * width * 4
  const radius = denoiseRadius(strength)
  const threshold = 20 + strength * 40

  for (let y = from; y < to; y++) {
    const top = Math.max(0, y - radius), bottom = Math.min(height - 1, y + radius)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (src[i + 3] === 0) continue
      const left = Math.max(0, x - radius), right = Math.min(width - 1, x + radius)
      let r = 0, g = 0, b = 0, total = 0
      for (let ny = top; ny <= bottom; ny++) {
        for (let nx = left; nx <= right; nx++) {
          const n = (ny * width + nx) * 4
          const dr = src[n] - src[i], dg = src[n + 1] - src[i + 1], db = src[n + 2] - src[i + 2]
          const distance = Math.sqrt(dr * dr + dg * dg + db * db)
          if (distance >= threshold) continue
          // See-through pixels are stored as black and must not darken the edge of a cut-out.
          const weight = (1 - distance / threshold) * src[n + 3]
          r += src[n] * weight
          g += src[n + 1] * weight
          b += src[n + 2] * weight
          total += weight
        }
      }
      out[i - shift] = src[i] * (1 - strength) + (r / total) * strength
      out[i + 1 - shift] = src[i + 1] * (1 - strength) + (g / total) * strength
      out[i + 2 - shift] = src[i + 2] * (1 - strength) + (b / total) * strength
    }
  }
  return out
}
