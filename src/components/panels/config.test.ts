import { describe, expect, it } from 'vitest'
import { LIGHT_SLIDERS, WHITE_BALANCE_PRESETS } from './config'

describe('white balance presets', () => {
  it('stay within the range of the sliders they move', () => {
    for (const key of ['warmth', 'tint'] as const) {
      const { min = 0, max = 0 } = LIGHT_SLIDERS.find((s) => s.key === key)!
      for (const preset of WHITE_BALANCE_PRESETS) {
        expect(preset[key]).toBeGreaterThanOrEqual(min)
        expect(preset[key]).toBeLessThanOrEqual(max)
      }
    }
  })
})
