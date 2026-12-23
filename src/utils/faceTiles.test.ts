import { describe, expect, it } from 'vitest'
import type { DetectedFace } from '../types'
import { faceTiles, mergeFaces } from './faceTiles'

const faceAt = (cx: number, cy: number, width: number): DetectedFace => ({
  keypoints: [{ x: cx - width / 2, y: cy - width / 2 }, { x: cx + width / 2, y: cy + width / 2 }],
})

describe('faceTiles', () => {
  it.each([[3000, 2000], [2000, 3000], [4000, 1000], [1000, 1000]])('shows any small face in %ix%i whole in some part', (w, h) => {
    const tiles = faceTiles(w, h)
    const half = Math.max(w, h) * 0.07
    for (let x = half; x <= w - half; x += w / 37) {
      for (let y = half; y <= h - half; y += h / 37) {
        expect(tiles.some((t) => x - half >= t.x - 1 && x + half <= t.x + t.w + 1 && y - half >= t.y - 1 && y + half <= t.y + t.h + 1)).toBe(true)
      }
    }
  })

  it('stays inside the photo and does not need many parts', () => {
    const tiles = faceTiles(3000, 2000)
    expect(tiles.length).toBeLessThanOrEqual(12)
    for (const t of tiles) {
      expect(t.x + t.w).toBeLessThanOrEqual(3000.001)
      expect(t.y + t.h).toBeLessThanOrEqual(2000.001)
    }
  })
})

describe('mergeFaces', () => {
  const left = { x: 0, y: 0, w: 400, h: 400 }, right = { x: 200, y: 0, w: 400, h: 400 }

  it('keeps a face once, from the part where it is most central', () => {
    const a = faceAt(390, 200, 60), b = faceAt(392, 201, 62)
    expect(mergeFaces([{ face: a, tile: left }, { face: b, tile: right }])).toEqual([b])
  })

  it('keeps neighbours apart and puts the largest first', () => {
    const small = faceAt(100, 200, 40), large = faceAt(160, 200, 60)
    expect(mergeFaces([{ face: small, tile: left }, { face: large, tile: left }])).toEqual([large, small])
  })
})
