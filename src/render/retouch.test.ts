import { describe, expect, it } from 'vitest'
import { applySelectionPixels, blendDab, sampledArea } from './retouch'

const fill = (width: number, height: number, rgba: number[]): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i++) data[i] = rgba[i % 4]
  return data
}

describe('blendDab', () => {
  const at = (x: number, y: number): number => (y * 9 + x) * 4

  it('blends most in the centre, less outwards and nothing past the radius', () => {
    const to = fill(9, 9, [0, 0, 0, 255])
    blendDab(to, fill(9, 9, [200, 100, 50, 255]), 9, 9, 4, 4, 3)
    expect([...to.slice(at(4, 4), at(4, 4) + 4)]).toEqual([140, 70, 35, 255])
    expect(to[at(5, 4)]).toBeLessThan(140)
    expect(to[at(5, 4)]).toBeGreaterThan(to[at(6, 4)])
    expect(to[at(7, 4)]).toBe(0)
    expect(to[at(0, 0)]).toBe(0)
  })

  it('is symmetrical', () => {
    const to = fill(9, 9, [0, 0, 0, 255])
    blendDab(to, fill(9, 9, [200, 200, 200, 255]), 9, 9, 4, 4, 4)
    expect(to[at(2, 4)]).toBe(to[at(6, 4)])
    expect(to[at(4, 2)]).toBe(to[at(4, 6)])
  })

  it('skips samples from outside the photo', () => {
    const to = fill(9, 9, [80, 80, 80, 255])
    const before = to.slice()
    blendDab(to, fill(9, 9, [0, 0, 0, 0]), 9, 9, 4, 4, 3)
    expect(to).toEqual(before)
  })

  it('handles a centre outside the buffer', () => {
    const to = fill(9, 9, [0, 0, 0, 255])
    blendDab(to, fill(9, 9, [200, 200, 200, 255]), 9, 9, -1, 4, 3)
    expect(to[at(0, 4)]).toBeGreaterThan(0)
    expect(to[at(2, 4)]).toBe(0)
  })
})

describe('applySelectionPixels', () => {
  const apply = (op: Parameters<typeof applySelectionPixels>[2], alpha: number, pixel = [100, 150, 200, 255]): number[] => {
    const d = new Uint8ClampedArray(pixel)
    applySelectionPixels(d, new Uint8ClampedArray([0, 0, 0, alpha]), op)
    return [...d]
  }

  it('leaves unselected pixels alone', () => {
    for (const op of ['erase', 'desaturate', 'brighten', 'darken'] as const) {
      expect(apply(op, 0)).toEqual([100, 150, 200, 255])
    }
  })

  it('erases by lowering alpha only, in proportion to the mask', () => {
    expect(apply('erase', 255)).toEqual([100, 150, 200, 0])
    expect(apply('erase', 51)).toEqual([100, 150, 200, 204])
  })

  it('turns fully selected pixels grey', () => {
    expect(apply('desaturate', 255)).toEqual([141, 141, 141, 255])
  })

  it('brightens and darkens, and stops at the ends of the range', () => {
    expect(apply('brighten', 255)).toEqual([130, 180, 230, 255])
    expect(apply('darken', 255)).toEqual([70, 120, 170, 255])
    expect(apply('darken', 51)).toEqual([94, 144, 194, 255])
    expect(apply('brighten', 255, [250, 0, 10, 255])).toEqual([255, 30, 40, 255])
    expect(apply('darken', 255, [10, 0, 250, 255])).toEqual([0, 0, 220, 255])
  })
})

describe('sampledArea', () => {
  const op = { type: 'heal' as const, points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 }], dx: 0.1, dy: -0.1, radius: 0.02 }

  it('covers every sample of the stroke', () => {
    expect(sampledArea(op, 1000, 500)).toEqual({ x: 578, y: 128, w: 144, h: 94 })
  })

  it('stays inside the photo', () => {
    expect(sampledArea({ ...op, dx: 0.4 }, 1000, 500)).toEqual({ x: 878, y: 128, w: 122, h: 94 })
    expect(sampledArea({ ...op, dx: 0.9 }, 1000, 500)).toBeNull()
  })
})
