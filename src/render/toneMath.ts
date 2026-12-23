/**
 * Exposure, highlights and shadows. The shader in webglRenderer.ts does the same
 * sums on the GPU; Enhance uses these to work out what an edit will do.
 */

export interface Tone {
  /** Factor for colour values as stored in the photo; 1 is no change */
  gain: number
  /** -1 to 1 */
  highlights: number
  /** -1 to 1 */
  shadows: number
}

/** The sliders run from 0.5 to 1.5, which is this many stops darker or brighter */
const STOPS_PER_UNIT = 3
const GAMMA = 2.2

export const exposureStops = (exposure: number): number => (exposure - 1) * STOPS_PER_UNIT
export const exposureForStops = (stops: number): number => 1 + stops / STOPS_PER_UNIT

export function toneFromSliders(sliders: { exposure: number; highlights: number; shadows: number }): Tone {
  const amount = (v: number): number => Math.max(-1, Math.min(1, (v - 1) * 2))
  return {
    // Photos store gamma-coded values, so a stop is less than a doubling of them
    gain: 2 ** (exposureStops(sliders.exposure) / GAMMA),
    highlights: amount(sliders.highlights),
    shadows: amount(sliders.shadows),
  }
}

/** Brighter exposure bends towards white instead of cutting off, so skies and skin keep their detail. */
export function exposeValue(v: number, gain: number): number {
  if (gain <= 1) return v * gain
  return v * gain / (1 + (gain ** 4 - 1) * v ** 4) ** 0.25
}

/** New brightness for brightness `y` (0-1). Always rises with `y`, or tones would swap places. */
export function shapeTone(y: number, { highlights, shadows }: Tone): number {
  const dark = y * (1 - y) ** 3 * (shadows > 0 ? 2 : 0.9)
  const bright = highlights > 0
    ? y ** 3 * (1 - y) * 0.9
    : y ** 3 * (1 - 0.85 * y) * 0.7
  return y + shadows * dark + highlights * bright
}

/** The whole curve for a grey pixel */
export const toneGrey = (v: number, tone: Tone): number => shapeTone(exposeValue(v, tone.gain), tone)
