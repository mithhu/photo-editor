import { describe, expect, it } from 'vitest'
import { hueOf, keepHue } from './keepHue'

describe('keepHue', () => {
  it('finds hues', () => {
    expect(hueOf(255, 0, 0)).toBe(0)
    expect(hueOf(255, 255, 0)).toBe(60)
    expect(hueOf(0, 0, 255)).toBe(240)
    expect(hueOf(255, 0, 255)).toBe(300)
    expect(hueOf(90, 90, 90)).toBe(0)
  })

  it('keeps the chosen colour and drops the others and greys', () => {
    expect(keepHue(200, 40, 40, 0, 30)).toBe(1)
    expect(keepHue(40, 40, 200, 0, 30)).toBe(0)
    expect(keepHue(120, 120, 120, 0, 30)).toBe(0)
  })

  it('works across the end of the colour wheel', () => {
    expect(keepHue(200, 40, 60, 0, 30)).toBe(1)
    expect(keepHue(200, 60, 40, 360, 30)).toBe(1)
  })

  it('fades out instead of stopping at once', () => {
    const kept = Array.from({ length: 256 }, (_, green) => keepHue(255, green, 0, 0, 30))
    for (let i = 1; i < 256; i++) expect(kept[i - 1] - kept[i]).toBeLessThan(0.05)
    expect(kept[0]).toBe(1)
    expect(kept[255]).toBe(0)
  })
})
