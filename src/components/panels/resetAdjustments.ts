import { INITIAL_EDIT_STATE } from '../../constants'
import type { EditState } from '../../types'
import { DETAIL_SLIDERS, EFFECT_SLIDERS, LIGHT_SLIDERS } from './config'

function defaultsFor(keys: (keyof EditState)[]): Partial<EditState> {
  return Object.fromEntries(keys.map((key) => [key, INITIAL_EDIT_STATE[key]]))
}

const TONE_KEYS = [...LIGHT_SLIDERS, ...DETAIL_SLIDERS].map((s) => s.key)

/** Defaults for everything in the desktop sidebar's Adjustments card */
export const ADJUSTMENT_DEFAULTS = defaultsFor([...TONE_KEYS, 'tiltShift', 'grain', 'selectiveColor', 'lightLeak'])

/** The mobile Adjust tab also holds the effect sliders, duotone and channel mixer */
export const COMPACT_ADJUSTMENT_DEFAULTS: Partial<EditState> = {
  ...ADJUSTMENT_DEFAULTS,
  ...defaultsFor([...EFFECT_SLIDERS.map((s) => s.key), 'gradientMap', 'channelMixer']),
}
