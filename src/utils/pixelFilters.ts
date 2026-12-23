const clamp = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v)

type RGBTuple = [number, number, number]

export interface PixelFilterOp {
  type: string
  value: number
}

export function applyBrightness(r: number, g: number, b: number, amount: number): RGBTuple {
  const f = amount
  return [r * f, g * f, b * f]
}

export function applyContrast(r: number, g: number, b: number, amount: number): RGBTuple {
  const f = amount
  return [
    ((r / 255 - 0.5) * f + 0.5) * 255,
    ((g / 255 - 0.5) * f + 0.5) * 255,
    ((b / 255 - 0.5) * f + 0.5) * 255,
  ]
}

export function applySaturate(r: number, g: number, b: number, amount: number): RGBTuple {
  const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return [
    gray + (r - gray) * amount,
    gray + (g - gray) * amount,
    gray + (b - gray) * amount,
  ]
}

export function applySepia(r: number, g: number, b: number, amount: number): RGBTuple {
  const sr = 0.393 * r + 0.769 * g + 0.189 * b
  const sg = 0.349 * r + 0.686 * g + 0.168 * b
  const sb = 0.272 * r + 0.534 * g + 0.131 * b
  return [
    r + (sr - r) * amount,
    g + (sg - g) * amount,
    b + (sb - b) * amount,
  ]
}

export function applyGrayscale(r: number, g: number, b: number, amount: number): RGBTuple {
  const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return [
    r + (gray - r) * amount,
    g + (gray - g) * amount,
    b + (gray - b) * amount,
  ]
}

export function applyHueRotate(r: number, g: number, b: number, degrees: number): RGBTuple {
  const rad = (degrees * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  // Standard hue-rotation matrix
  const nr = clamp(
    r * (0.213 + cos * 0.787 - sin * 0.213) +
    g * (0.715 - cos * 0.715 - sin * 0.715) +
    b * (0.072 - cos * 0.072 + sin * 0.928)
  )
  const ng = clamp(
    r * (0.213 - cos * 0.213 + sin * 0.143) +
    g * (0.715 + cos * 0.285 + sin * 0.140) +
    b * (0.072 - cos * 0.072 - sin * 0.283)
  )
  const nb = clamp(
    r * (0.213 - cos * 0.213 - sin * 0.787) +
    g * (0.715 - cos * 0.715 + sin * 0.715) +
    b * (0.072 + cos * 0.928 + sin * 0.072)
  )
  return [nr, ng, nb]
}

/** Warmer (above 0) or cooler; greener (above 0) or pinker. Black has no colour to shift. */
export function applyWhiteBalance(r: number, g: number, b: number, warmth: number, tint: number): RGBTuple {
  const t = clamp((0.2126 * r + 0.7152 * g + 0.0722 * b) * 4) / 255
  const step = 0.117 * 255 * t * t * (3 - 2 * t)
  return [r + warmth * step, g + tint * step, b - warmth * step]
}

/**
 * Apply a sequence of filter operations to pixel data in-place.
 * Each op is { type: string, value: number }.
 * Makes the filter thumbnails, so it must match the filter step in webglRenderer.ts:
 * only hue-rotate clamps on the way. The final clamp is the pixel array's own.
 */
export function applyPixelFilters(imgData: ImageData, ops: PixelFilterOp[]): void {
  if (!ops || ops.length === 0) return
  const d = imgData.data
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2]
    for (let j = 0; j < ops.length; j++) {
      const { type, value } = ops[j]
      switch (type) {
        case 'brightness':
          [r, g, b] = applyBrightness(r, g, b, value)
          break
        case 'contrast':
          [r, g, b] = applyContrast(r, g, b, value)
          break
        case 'saturate':
          [r, g, b] = applySaturate(r, g, b, value)
          break
        case 'sepia':
          [r, g, b] = applySepia(r, g, b, value)
          break
        case 'grayscale':
          [r, g, b] = applyGrayscale(r, g, b, value)
          break
        case 'hue-rotate':
          [r, g, b] = applyHueRotate(r, g, b, value)
          break
        case 'warmth':
          [r, g, b] = applyWhiteBalance(r, g, b, value, 0)
          break
        case 'tint':
          [r, g, b] = applyWhiteBalance(r, g, b, 0, value)
          break
      }
    }
    d[i] = r
    d[i + 1] = g
    d[i + 2] = b
  }
}
