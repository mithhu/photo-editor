import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import { measurePhoto } from '../utils/photoStats'
import { editsForFix, planFix } from './fixPlan'

/** A photo with every brightness from `from` to `to`, and some colour */
function ramp(from: number, to: number, colour = 60): Uint8ClampedArray {
  const data = new Uint8ClampedArray(256 * 4)
  for (let i = 0; i < 256; i++) {
    const v = from + ((to - from) * i) / 255
    data.set([v + colour, v, v - colour / 2, 255], i * 4)
  }
  return data
}

describe('planFix', () => {
  it('leaves a good photo alone', () => {
    const { needs } = planFix(measurePhoto(ramp(4, 215, 95)), 0.5)
    expect(needs).toEqual({ light: false, colour: false, noise: false })
  })

  it('brightens a dark photo and reduces the grain that this brings out', () => {
    const stats = measurePhoto(ramp(0, 70, 10))
    const plan = planFix(stats, 1.6)
    expect(plan.needs).toEqual({ light: true, colour: true, noise: true })
    expect(plan.light.exposure).toBeGreaterThan(1.1)
    // The same grain would hardly show in a photo that stays as it is
    expect(planFix(measurePhoto(ramp(4, 215, 95)), 1.6).needs.noise).toBe(false)
  })

  it('reduces more grain more strongly, up to a limit', () => {
    const stats = measurePhoto(ramp(4, 215, 95))
    expect(planFix(stats, 4).noise).toBeGreaterThan(planFix(stats, 2.5).noise)
    expect(planFix(stats, 50).noise).toBe(0.9)
  })

  it('only includes the fixes that are switched on', () => {
    const plan = planFix(measurePhoto(ramp(0, 70, 10)), 0)
    expect(editsForFix(plan, { light: false, colour: false, noise: true })).toEqual(INITIAL_EDIT_STATE)
    const edits = editsForFix(plan, { light: true, colour: false, noise: false })
    expect(edits.exposure).toBe(plan.light.exposure)
    expect(edits.vibrance).toBe(0)
  })
})
