export interface PhotoStats {
  /** Brightness (0-1) that a given share of the pixels lies below */
  percentile: (share: number) => number
  /** Average brightness, 0-1 */
  mean: number
  /** Average difference between a pixel's strongest and weakest channel, 0-1 */
  colorfulness: number
  /** Average colour of the pixels that are close to grey, or null if there are too few to judge a colour cast */
  grey: { r: number; g: number; b: number } | null
}

/** Colour differences up to this count as a grey thing under coloured light */
const NEAR_GREY = 0.15
const ENOUGH_GREY = 0.15

/** Brightness and colour of a photo from its RGBA pixels. See-through pixels don't count. */
export function measurePhoto(pixels: Uint8ClampedArray): PhotoStats {
  const histogram = new Float64Array(256)
  const grey = { r: 0, g: 0, b: 0, count: 0 }
  let count = 0, brightness = 0, colorfulness = 0

  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const spread = Math.max(r, g, b) - Math.min(r, g, b)
    histogram[Math.round(luma)]++
    brightness += luma
    colorfulness += spread
    count++
    // Black and burnt-out areas have no reliable colour
    if (luma > 40 && Math.max(r, g, b) < 250 && spread < NEAR_GREY * 255) {
      grey.r += r
      grey.g += g
      grey.b += b
      grey.count++
    }
  }

  return {
    percentile: (share) => {
      let below = 0
      for (let i = 0; i < 256; i++) {
        below += histogram[i]
        if (below >= share * count && below > 0) return i / 255
      }
      return 0.5
    },
    mean: count ? brightness / count / 255 : 0.5,
    colorfulness: count ? colorfulness / count / 255 : 0,
    grey: grey.count > count * ENOUGH_GREY
      ? { r: grey.r / grey.count / 255, g: grey.g / grey.count / 255, b: grey.b / grey.count / 255 }
      : null,
  }
}

const SAMPLE_SIZE = 256

export function measureCanvas(canvas: HTMLCanvasElement): PhotoStats {
  const scale = Math.min(1, SAMPLE_SIZE / Math.max(canvas.width, canvas.height))
  const sample = document.createElement('canvas')
  sample.width = Math.max(1, Math.round(canvas.width * scale))
  sample.height = Math.max(1, Math.round(canvas.height * scale))
  const ctx = sample.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(canvas, 0, 0, sample.width, sample.height)
  return measurePhoto(ctx.getImageData(0, 0, sample.width, sample.height).data)
}
