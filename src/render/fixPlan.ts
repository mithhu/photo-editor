/** Works out what "Fix my photo" should do. The drawing is in fixPhoto.ts. */
import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState } from '../types'
import { enhanceTone } from '../utils/autoEnhance'
import type { PhotoStats } from '../utils/photoStats'
import { toneFromSliders, toneGrey } from './toneMath'

export const FIXES = ['light', 'colour', 'noise'] as const
export type Fix = (typeof FIXES)[number]
export type Fixes = Record<Fix, boolean>

export interface FixPlan {
  light: Pick<EditState, 'exposure' | 'contrast' | 'highlights' | 'shadows'>
  colour: Pick<EditState, 'vibrance' | 'warmth'>
  /** Strength of the noise reduction, 0 to 1 */
  noise: number
  /** What this photo needs. The rest is ready in case someone wants it anyway. */
  needs: Fixes
}

/** Used when someone asks for less noise in a photo that seems to have none */
const GENTLE = 0.4
/** Grain below this is hardly visible */
const VISIBLE_NOISE = 1.4

/** Brightness changes below this, out of 1, are hard to see */
const VISIBLE_CHANGE = 0.045

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

export function planFix(stats: PhotoStats, noise: number): FixPlan {
  const { exposure, contrast, highlights, shadows, vibrance, warmth } = enhanceTone(stats)
  const { gain } = toneFromSliders({ exposure, highlights: 1, shadows: 1 })
  const tone = toneFromSliders({ exposure, highlights, shadows })
  const change = Math.max(...[0.1, 0.25, 0.5, 0.75, 0.9].map((v) => Math.abs(toneGrey(v, tone) - v)))
  // Making a photo brighter makes its grain stand out more
  const visible = noise * clamp(gain, 1, 2)
  const strength = Math.round(clamp((visible - VISIBLE_NOISE) / 3.5, 0, 0.9) * 100) / 100
  const isNoisy = strength >= 0.1
  return {
    light: { exposure, contrast, highlights, shadows },
    colour: { vibrance, warmth },
    noise: isNoisy ? strength : GENTLE,
    needs: {
      light: change >= VISIBLE_CHANGE || contrast >= 1.05,
      colour: vibrance >= 0.05 || warmth >= 0.02,
      noise: isNoisy,
    },
  }
}

/** Light and colour as ordinary edits, so the editor can continue where the fix left off */
export const editsForFix = (plan: FixPlan, use: Fixes): EditState => ({
  ...INITIAL_EDIT_STATE,
  ...(use.light ? plan.light : {}),
  ...(use.colour ? plan.colour : {}),
})
