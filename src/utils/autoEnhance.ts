/**
 * One-tap enhancement: works out tone and colour settings for an unedited photo.
 * It moves the photo part of the way towards a well-exposed one, so night scenes
 * stay dark and snow stays bright.
 */
import { exposeValue, exposureForStops, toneFromSliders, toneGrey } from '../render/toneMath'
import type { BeautySettings, ReshapeSettings } from '../types'
import { measureCanvas, type PhotoStats } from './photoStats'

export interface ToneFix {
  brightness: number
  contrast: number
  exposure: number
  highlights: number
  shadows: number
  saturation: number
  vibrance: number
  warmth: number
}

interface EnhanceResult extends ToneFix {
  beauty: BeautySettings
  reshape: ReshapeSettings
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))
const round = (v: number): number => Math.round(v * 100) / 100

/** Photos whose middle brightness is in this range are left alone */
const DARKEST_MIDDLE = 0.38
const BRIGHTEST_MIDDLE = 0.6
/** Photos store gamma-coded values: doubling one takes this many stops */
const STOPS_PER_DOUBLING = 2.2

/** Exposure slider value that brings a photo closer to a normal brightness; 1 if it is fine already */
export function suggestExposure({ percentile, mean }: PhotoStats): number {
  const stopsTo = (from: number, to: number): number => Math.log2(to / Math.max(0.02, from)) * STOPS_PER_DOUBLING
  // The median alone is fooled by a dark backdrop or a bright sky
  const middle = (percentile(0.5) + mean) / 2
  const white = percentile(0.99)
  let stops = 0
  if (middle > BRIGHTEST_MIDDLE) {
    // Only a little: what is burnt out would turn grey
    stops = Math.max(-0.4, stopsTo(middle, BRIGHTEST_MIDDLE) * 0.5)
  } else if (middle < DARKEST_MIDDLE) {
    // A photo that already has bright areas (a window, a face in the dark) would lose them
    stops = stopsTo(middle, DARKEST_MIDDLE) * 0.6 * clamp((1.15 - percentile(0.95)) / 0.4, 0.3, 1)
    // Nothing near white means the whole photo is too dark
    if (white < 0.8) stops = Math.max(stops, stopsTo(white, 0.85) * 0.8)
  }
  return Math.abs(stops) < 0.1 ? 1 : round(exposureForStops(clamp(stops, -0.4, 1.5)))
}

/** Contrast slider value that makes better use of the range from black (`low`) to white (`high`) */
export function suggestContrast(low: number, high: number, middle: number): number {
  const range = Math.max(0.05, high - low)
  // Contrast darkens whatever is below half, so a dark photo gets less
  const room = clamp((middle - 0.15) / 0.25, 0, 1)
  return range >= 0.8 ? 1 : round(1 + Math.min(0.4, 0.8 - range) * room)
}

export function enhanceTone(stats: PhotoStats): ToneFix {
  const { percentile, colorfulness, grey } = stats
  const exposure = suggestExposure(stats)
  const { gain } = toneFromSliders({ exposure, highlights: 1, shadows: 1 })

  // Deep shadows open up a little; nearly white areas come down a little
  const dark = exposeValue(percentile(0.2), gain)
  const bright = exposeValue(percentile(0.95), gain)
  const shadows = round(1 + clamp((0.22 - dark) * 0.7, 0, 0.12))
  const highlights = round(1 - clamp((bright - 0.88) * 1.2, 0, 0.12))

  const tone = toneFromSliders({ exposure, highlights, shadows })
  const contrast = suggestContrast(toneGrey(percentile(0.01), tone), toneGrey(percentile(0.99), tone), toneGrey(percentile(0.5), tone))

  // Black and white photos have no colour to boost, and colourful ones need none
  const dull = colorfulness < 0.015 ? 0 : clamp((0.3 - colorfulness) / 0.3, 0, 1)
  const blueCast = grey ? grey.b - grey.r : 0

  return {
    brightness: 1,
    contrast,
    exposure,
    highlights,
    shadows,
    saturation: 1,
    vibrance: round(dull * 0.3),
    // Half-way only: some of the blue may be the light of the scene
    warmth: round(clamp((blueCast - 0.03) * 2, 0, 0.1)),
  }
}

export function analyzeAndEnhance(unedited: HTMLCanvasElement): EnhanceResult {
  return {
    ...enhanceTone(measureCanvas(unedited)),
    beauty: { smooth: 10, blemish: 10, evenness: 8, brightenEyes: 12, teethWhiten: 8 },
    reshape: { slimFace: 15, biggerEyes: 10, noseSlim: 5, jawline: 10 },
  }
}
