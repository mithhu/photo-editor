/**
 * Fast bilateral-style denoise: averages each pixel with similar neighbours.
 * Works on raw RGBA pixels so it can run in a worker.
 */
export function denoisePixels(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  /** 0 to 1; how much of the smoothed photo to use */
  strength: number,
  onRow?: (finished: number) => void,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src)
  const radius = strength < 0.3 ? 1 : strength < 0.7 ? 2 : 3
  const threshold = 20 + strength * 40

  for (let y = 0; y < height; y++) {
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
      out[i] = src[i] * (1 - strength) + (r / total) * strength
      out[i + 1] = src[i + 1] * (1 - strength) + (g / total) * strength
      out[i + 2] = src[i + 2] * (1 - strength) + (b / total) * strength
    }
    onRow?.(y + 1)
  }
  return out
}
