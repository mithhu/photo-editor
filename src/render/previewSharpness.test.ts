import { describe, expect, it } from 'vitest'
import { isWorthRedrawing, previewRatio, ratioWhileEditing } from './previewSharpness'

const layout = { width: 900, height: 600, scale: 0.15 }
const limits = { maxDimension: 16384, maxPixels: 100_000_000 }

describe('previewRatio', () => {
  it('matches the screen at fit size and below', () => {
    expect(previewRatio(layout, 1, 2, limits, false)).toBe(2)
    expect(previewRatio(layout, 0.5, 2, limits, false)).toBe(2)
  })

  it('follows the zoom', () => {
    expect(previewRatio(layout, 2.5, 1, limits, false)).toBe(2.5)
  })

  it('stops at the detail the photo has', () => {
    expect(previewRatio({ ...layout, scale: 0.5 }, 4, 1, limits, false)).toBe(2)
  })

  it('never goes below the screen, even for a small photo', () => {
    expect(previewRatio({ ...layout, scale: 1 }, 4, 2, limits, false)).toBe(2)
  })

  it('stays within the pixel budgets', () => {
    const pixels = (slow: boolean, max: number): number => {
      const r = previewRatio({ width: 1400, height: 900, scale: 0.1 }, 4, 2, { ...limits, maxPixels: max }, slow)
      return 1400 * 900 * r * r
    }
    expect(pixels(false, 100_000_000)).toBeCloseTo(12_000_000, -2)
    expect(pixels(false, 16_777_216)).toBeCloseTo(16_777_216 / 3, -2)
    // Not below what the screen shows anyway
    expect(pixels(true, 100_000_000)).toBeCloseTo(1400 * 900 * 4, -2)
  })
})

describe('isWorthRedrawing', () => {
  it('sharpens, and goes back at fit size, but not for a small step out', () => {
    expect(isWorthRedrawing(1, 2, 1)).toBe(true)
    expect(isWorthRedrawing(4, 3, 1)).toBe(false)
    expect(isWorthRedrawing(4, 1.5, 1)).toBe(true)
    expect(isWorthRedrawing(1.5, 1, 1)).toBe(true)
    expect(isWorthRedrawing(1, 1, 1)).toBe(false)
  })
})

describe('ratioWhileEditing', () => {
  it('drops to the screen ratio only when a frame would be slow', () => {
    expect(ratioWhileEditing(3, 1, { base: 100, overlays: 5 }, true)).toBe(1)
    expect(ratioWhileEditing(3, 1, { base: 100, overlays: 5 }, false)).toBe(3)
    expect(ratioWhileEditing(3, 1, { base: 10, overlays: 5 }, true)).toBe(3)
    expect(ratioWhileEditing(1, 1, { base: 500, overlays: 5 }, true)).toBe(1)
  })
})
