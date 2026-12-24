import type { EditState } from '../../types'

/** Numeric EditState fields that a slider can drive directly */
type NumericKey = { [K in keyof EditState]: EditState[K] extends number ? K : never }[keyof EditState]

export interface SimpleAdjustment {
  key: NumericKey
  label: string
  icon: string
  normal: number
  /** Distance from normal to the strongest setting */
  reach: number
  /** Has no setting below normal */
  oneWay?: boolean
}

/** In the order most photos need them */
export const SIMPLE_ADJUSTMENTS: SimpleAdjustment[] = [
  { key: 'exposure', label: 'Exposure', icon: '◐', normal: 1, reach: 0.5 },
  { key: 'highlights', label: 'Highlights', icon: '○', normal: 1, reach: 0.5 },
  { key: 'shadows', label: 'Shadows', icon: '●', normal: 1, reach: 0.5 },
  { key: 'contrast', label: 'Contrast', icon: '◑', normal: 1, reach: 0.5 },
  { key: 'brightness', label: 'Brightness', icon: '☀', normal: 1, reach: 0.5 },
  { key: 'saturation', label: 'Saturation', icon: '◉', normal: 1, reach: 1 },
  { key: 'vibrance', label: 'Vibrance', icon: '✦', normal: 0, reach: 1 },
  { key: 'warmth', label: 'Warmth', icon: '♨', normal: 0, reach: 1 },
  { key: 'tint', label: 'Tint', icon: '◈', normal: 0, reach: 1 },
  { key: 'sharpen', label: 'Sharpness', icon: '△', normal: 0, reach: 100, oneWay: true },
  { key: 'clarity', label: 'Clarity', icon: '◬', normal: 0, reach: 1 },
  { key: 'vignette', label: 'Vignette', icon: '◍', normal: 0, reach: 1, oneWay: true },
]

/** What the slider shows: 0 is unchanged, 100 the strongest */
export const toShown = ({ normal, reach, oneWay }: SimpleAdjustment, value: number): number =>
  Math.min(100, Math.max(oneWay ? 0 : -100, Math.round(((value - normal) / reach) * 100)))

export const fromShown = ({ normal, reach }: SimpleAdjustment, shown: number): number =>
  Math.round((normal + (shown / 100) * reach) * 10000) / 10000

export const SIMPLE_FILTERS = ['none', 'vivid', 'vivid-warm', 'vivid-cool', 'dramatic', 'golden-hour', 'fresh', 'cinematic', 'bw', 'noir']
