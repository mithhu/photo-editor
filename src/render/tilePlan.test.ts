import { describe, expect, it } from 'vitest'
import { planTiles } from './tilePlan'

describe('planTiles', () => {
  it('uses one tile when everything fits', () => {
    expect(planTiles(500, 500, 400)).toEqual([{ from: 0, keepFrom: 0, keepTo: 500 }])
  })

  it.each([[1000, 256, 0], [1000, 256, 40], [257, 256, 90], [7800, 2048, 361], [5200, 1024, 480]])(
    'covers %i pixels with %i pixel tiles and %i overlap, without gaps', (length, tile, overlap) => {
      const spans = planTiles(length, tile, overlap)!
      let done = 0
      for (const { from, keepFrom, keepTo } of spans) {
        expect(keepFrom).toBe(done)
        expect(keepTo).toBeGreaterThan(keepFrom)
        expect(from).toBeGreaterThanOrEqual(0)
        expect(from + tile).toBeLessThanOrEqual(length)
        if (from > 0) expect(keepFrom - from).toBeGreaterThanOrEqual(overlap)
        if (from + tile < length) expect(from + tile - keepTo).toBeGreaterThanOrEqual(overlap)
        done = keepTo
      }
      expect(done).toBe(length)
    })

  it('gives up when the overlap leaves no room', () => {
    expect(planTiles(1000, 256, 100)).toBeNull()
  })
})
