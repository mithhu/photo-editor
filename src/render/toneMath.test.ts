import { describe, expect, it } from 'vitest'
import { exposeValue, exposureForStops, exposureStops, shapeTone, toneFromSliders, toneGrey } from './toneMath'

const steps = Array.from({ length: 101 }, (_, i) => i / 100)
const tone = (sliders: Partial<Parameters<typeof toneFromSliders>[0]>) => toneFromSliders({ exposure: 1, highlights: 1, shadows: 1, ...sliders })

describe('tone sliders', () => {
  it('change nothing at their default', () => {
    steps.forEach((v) => expect(toneGrey(v, tone({}))).toBeCloseTo(v, 10))
  })

  it('never swap tones or leave the 0-1 range, at any combination', () => {
    for (const exposure of [0.5, 0.75, 1, 1.25, 1.5]) for (const highlights of [0.5, 1, 1.5]) for (const shadows of [0.5, 1, 1.5]) {
      const out = steps.map((v) => toneGrey(v, tone({ exposure, highlights, shadows })))
      out.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1.0001)
        if (i > 0) expect(v).toBeGreaterThan(out[i - 1])
      })
    }
  })

  it('Shadows moves dark tones and leaves bright ones', () => {
    for (const shadows of [0.5, 1.5]) {
      const moved = (v: number): number => (shapeTone(v, tone({ shadows })) - v) * Math.sign(shadows - 1)
      expect(moved(0.2)).toBeGreaterThan(0.06)
      expect(moved(0.85)).toBeLessThan(0.01)
      expect(moved(0.85)).toBeGreaterThanOrEqual(0)
    }
  })

  it('Highlights moves bright tones and leaves dark ones', () => {
    for (const highlights of [0.5, 1.5]) {
      const moved = (v: number): number => (shapeTone(v, tone({ highlights })) - v) * Math.sign(highlights - 1)
      expect(moved(0.8)).toBeGreaterThan(0.06)
      expect(moved(0.15)).toBeLessThan(0.01)
      expect(moved(0.15)).toBeGreaterThanOrEqual(0)
    }
  })

  it('Exposure counts in stops and keeps white from cutting off', () => {
    expect(exposureStops(1.5)).toBe(1.5)
    expect(exposureForStops(exposureStops(0.7))).toBeCloseTo(0.7)
    const oneStop = toneFromSliders({ exposure: exposureForStops(1), highlights: 1, shadows: 1 }).gain
    expect(oneStop ** 2.2).toBeCloseTo(2)
    expect(exposeValue(0.1, oneStop)).toBeCloseTo(0.1 * oneStop, 3)
    expect(exposeValue(0.9, oneStop)).toBeLessThan(1)
    expect(exposeValue(1, oneStop)).toBeCloseTo(1)
  })
})
