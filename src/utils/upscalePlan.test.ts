import { describe, expect, it } from 'vitest'
import { cutIntoTiles, describeTimeLeft, describeUpscaleLimit } from './upscalePlan'

const desktop = { maxDimension: 16384, maxPixels: 100_000_000 }
const phone = { maxDimension: 4096 * 4, maxPixels: 16_777_216 }

describe('describeUpscaleLimit', () => {
  it('allows ordinary photos and explains when one is too large', () => {
    expect(describeUpscaleLimit({ w: 4000, h: 3000 }, desktop)).toBeNull()
    expect(describeUpscaleLimit({ w: 6000, h: 4000 }, desktop)).toContain('6000×4000')
    expect(describeUpscaleLimit({ w: 4000, h: 3000 }, phone)).toContain('left as it is')
    expect(describeUpscaleLimit({ w: 9000, h: 100 }, desktop)).not.toBeNull()
  })
})

describe('cutIntoTiles', () => {
  it.each([[1, 1], [128, 128], [129, 40], [240, 240], [1000, 777]])('covers a %i×%i photo exactly once', (w, h) => {
    const hits = new Uint8Array(w * h)
    for (const t of cutIntoTiles({ w, h }, 128, 8)) {
      expect(t.w).toBe(Math.min(128, w))
      expect(t.h).toBe(Math.min(128, h))
      expect(t.x + t.w).toBeLessThanOrEqual(w)
      expect(t.y + t.h).toBeLessThanOrEqual(h)
      // Kept pixels are away from the edges of the piece, except at the photo's own edge
      expect(t.keepX === 0 || t.keepX - t.x >= 8).toBe(true)
      expect(t.keepX + t.keepW === w || t.x + t.w - t.keepX - t.keepW >= 8).toBe(true)
      for (let y = t.keepY; y < t.keepY + t.keepH; y++) for (let x = t.keepX; x < t.keepX + t.keepW; x++) hits[y * w + x]++
    }
    expect(hits.every((n) => n === 1)).toBe(true)
  })
})

describe('describeTimeLeft', () => {
  it('uses round, readable numbers', () => {
    expect(describeTimeLeft(3000)).toBe('a few seconds left')
    expect(describeTimeLeft(41_000)).toBe('about 50 seconds left')
    expect(describeTimeLeft(60_000)).toBe('about 1 minute left')
    expect(describeTimeLeft(61_000)).toBe('about 2 minutes left')
  })
})
