import { toneFromSliders, toneGrey } from '../render/toneMath'
import { suggestContrast, suggestExposure } from './autoEnhance'
import { measureCanvas, type PhotoStats } from './photoStats'

/** Difference between the channels of grey areas that people notice */
const CAST_THRESHOLD = 0.03
/** What Warmth or Tint at 1 adds to a channel */
const FULL_SHIFT = 0.117
const LOW_CONTRAST_RANGE = 0.6

interface ExposureChange {
  brightness?: number
  exposure?: number
  contrast?: number
  warmth?: number
  tint?: number
}

export interface ExposureSuggestion {
  label: string
  description: string
  changes: ExposureChange
}

/** Settings that cancel most of the colour cast of grey areas, or null if there is none to speak of */
export function suggestWhiteBalance(grey: PhotoStats['grey']): { warmth: number; tint: number; cast: string } | null {
  if (!grey) return null
  const warm = (grey.r - grey.b) / 2
  const green = grey.g - (grey.r + grey.b) / 2
  if (Math.max(Math.abs(warm), Math.abs(green)) < CAST_THRESHOLD) return null
  // Not all of it: what looks like a cast may be a cream wall
  const setting = (cast: number): number => Math.round(Math.max(-0.6, Math.min(0.6, -cast * 0.6 / FULL_SHIFT)) * 100) / 100
  const cast = Math.abs(warm) >= Math.abs(green) ? (warm > 0 ? 'warm' : 'cool') : green > 0 ? 'green' : 'magenta'
  return { warmth: setting(warm), tint: setting(green), cast }
}

export function suggestionsFor(stats: PhotoStats): ExposureSuggestion[] {
  const suggestions: ExposureSuggestion[] = []

  const exposure = suggestExposure(stats)
  if (exposure !== 1) {
    suggestions.push(exposure > 1
      ? { label: 'Brighten', description: 'Image appears underexposed', changes: { brightness: 1, exposure } }
      : { label: 'Darken', description: 'Image appears overexposed', changes: { brightness: 1, exposure } })
  }

  const balance = suggestWhiteBalance(stats.grey)
  if (balance) {
    const { warmth, tint, cast } = balance
    suggestions.push({ label: 'Fix White Balance', description: `Detected ${cast} cast`, changes: { warmth, tint } })
  }

  const tone = toneFromSliders({ exposure, highlights: 1, shadows: 1 })
  const [low, middle, high] = [0.01, 0.5, 0.99].map((share) => toneGrey(stats.percentile(share), tone))
  const contrast = suggestContrast(low, high, middle)
  if (high - low < LOW_CONTRAST_RANGE && contrast > 1.05) {
    suggestions.push({ label: 'Boost Contrast', description: 'Image has low tonal range', changes: { contrast } })
  }

  return suggestions
}

export const getExposureSuggestions = (unedited: HTMLCanvasElement): ExposureSuggestion[] => suggestionsFor(measureCanvas(unedited))
