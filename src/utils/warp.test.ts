import { describe, expect, it } from 'vitest'
import { warpPixels } from './warp'

const W = 6
const row = (...pixels: [number, number][]): Uint8ClampedArray => new Uint8ClampedArray(pixels.flatMap(([v, a]) => [v, v, v, a]))
const shift = (dx: number) => ({ x: 0, y: 0, width: W, height: 1, offsets: Float32Array.from({ length: W * 2 }, (_, i) => (i % 2 ? 0 : dx)) })

describe('warpPixels', () => {
  it('moves pixels and blends between them', () => {
    const src = row([0, 255], [100, 255], [200, 255], [200, 255], [0, 255], [0, 255])
    const dst = new Uint8ClampedArray(src)
    expect(warpPixels(src, dst, W, 1, shift(0.5))).toBe(true)
    expect([dst[4], dst[8]]).toEqual([50, 150])
  })

  it('does nothing without offsets', () => {
    const src = row([1, 255], [2, 255], [3, 255], [4, 255], [5, 255], [6, 255])
    const dst = new Uint8ClampedArray(src)
    expect(warpPixels(src, dst, W, 1, shift(0))).toBe(false)
    expect(dst).toEqual(src)
  })

  it('does not darken the edge of a cut-out', () => {
    const src = row([200, 255], [200, 255], [200, 255], [0, 0], [0, 0], [0, 0])
    const dst = new Uint8ClampedArray(src)
    warpPixels(src, dst, W, 1, shift(0.5))
    expect([dst[12], dst[15]]).toEqual([200, 128])
  })
})
