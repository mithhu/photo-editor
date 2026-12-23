/**
 * Blur radii and line widths of the face effects were chosen on photos reduced
 * to at most 1024 pixels. Scaling them keeps the look the same at any resolution.
 */
export const TUNED_SIZE = 1024

export interface EffectScale {
  /** Canvas pixels per pixel of the reduced photo */
  unit: number
  /** Size of the whole photo when reduced */
  photoWidth: number
  photoHeight: number
}

/** Radius of a box blur that covers the same part of the photo as `radius` does at the reduced size. */
export function tunedRadius(radius: number, unit: number): number {
  return Math.round(((2 * radius + 1) * unit - 1) / 2)
}
