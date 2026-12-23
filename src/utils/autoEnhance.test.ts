import { describe, expect, it } from 'vitest'
import { toneFromSliders, toneGrey } from '../render/toneMath'
import { enhanceTone } from './autoEnhance'
import { suggestionsFor, suggestWhiteBalance } from './exposureSuggestions'
import { measurePhoto } from './photoStats'

/** Greys spread evenly from `from` to `to`, tinted by a factor per channel */
function photo(from: number, to: number, [r, g, b] = [1, 1, 1]) {
  const pixels = new Uint8ClampedArray(1000 * 4)
  for (let i = 0; i < 1000; i++) {
    const v = (from + (to - from) * i / 999) * 255
    pixels.set([v * r, v * g, v * b, 255], i * 4)
  }
  return measurePhoto(pixels)
}
const labels = (stats: ReturnType<typeof photo>): string[] => suggestionsFor(stats).map((s) => s.label)

describe('measurePhoto', () => {
  it('finds brightness, colour and percentiles', () => {
    const stats = photo(0, 1)
    expect(stats.mean).toBeCloseTo(0.5, 1)
    expect(stats.percentile(0.1)).toBeCloseTo(0.1, 1)
    expect(stats.colorfulness).toBeCloseTo(0)
  })

  it('ignores see-through pixels and copes with an empty photo', () => {
    expect(measurePhoto(new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 255])).mean).toBeCloseTo(1)
    const empty = enhanceTone(measurePhoto(new Uint8ClampedArray(16)))
    Object.values(empty).forEach((v) => expect(Number.isFinite(v)).toBe(true))
  })
})

describe('enhanceTone', () => {
  it('leaves a well-exposed photo almost alone', () => {
    const fix = enhanceTone(photo(0.02, 0.96))
    expect(fix.exposure).toBe(1)
    expect(fix.contrast).toBe(1)
    expect(fix.vibrance).toBe(0)
    expect(labels(photo(0.02, 0.96))).toEqual([])
  })

  it('brightens a dark photo without burning it out', () => {
    const stats = photo(0, 0.4)
    const fix = enhanceTone(stats)
    expect(fix.exposure).toBeGreaterThan(1.2)
    expect(toneGrey(stats.percentile(0.99), toneFromSliders(fix))).toBeLessThan(0.95)
    expect(labels(stats)).toContain('Brighten')
  })

  it('darkens a bright photo only a little', () => {
    const fix = enhanceTone(photo(0.6, 1))
    expect(fix.exposure).toBeLessThan(1)
    expect(fix.exposure).toBeGreaterThan(0.85)
    expect(labels(photo(0.6, 1))).toContain('Darken')
  })

  it('adds contrast to a flat photo', () => {
    expect(enhanceTone(photo(0.35, 0.65)).contrast).toBeGreaterThan(1.2)
    expect(labels(photo(0.35, 0.65))).toEqual(['Boost Contrast'])
  })
})

describe('suggestWhiteBalance', () => {
  it('moves against the cast', () => {
    expect(suggestWhiteBalance(photo(0.2, 0.8, [1, 0.95, 0.84]).grey)?.warmth).toBeLessThan(-0.1)
    expect(suggestWhiteBalance(photo(0.2, 0.8, [0.84, 0.95, 1]).grey)?.warmth).toBeGreaterThan(0.1)
    expect(suggestWhiteBalance(photo(0.2, 0.8, [0.86, 1, 0.86]).grey)?.tint).toBeLessThan(-0.1)
    expect(suggestWhiteBalance(photo(0.2, 0.8).grey)).toBeNull()
  })
})
