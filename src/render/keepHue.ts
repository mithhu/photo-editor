/** Hue of a colour in degrees, 0 for greys */
export function hueOf(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b), delta = max - Math.min(r, g, b)
  if (delta === 0) return 0
  const h = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return (h * 60 + 360) % 360
}

const SOFT_EDGE = 12
const ramp = (v: number): number => Math.min(1, Math.max(0, v))

/**
 * How much of a pixel's colour to keep, 0 to 1, when only hues within `range`
 * degrees of `hue` stay. The edges are soft, or gradients turn into jagged patches.
 */
export function keepHue(r: number, g: number, b: number, hue: number, range: number): number {
  const max = Math.max(r, g, b)
  const saturation = max > 0 ? (max - Math.min(r, g, b)) / max : 0
  const away = Math.abs(hueOf(r, g, b) - hue) % 360
  const distance = Math.min(away, 360 - away)
  return ramp((range + SOFT_EDGE - distance) / SOFT_EDGE) * ramp((saturation - 0.05) / 0.06)
}
