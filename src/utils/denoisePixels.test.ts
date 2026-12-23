import { describe, expect, it } from 'vitest'
import { denoisePixels } from './denoisePixels'

const image = (w: number, h: number, value: (x: number, y: number) => [number, number]): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [v, a] = value(x, y)
    data.set([v, v, v, a], (y * w + x) * 4)
  }
  return data
}

describe('denoisePixels', () => {
  it('evens out noise but keeps strong edges', () => {
    const src = image(20, 20, (x, y) => [(x < 10 ? 60 : 200) + ((x + y) % 2 ? 8 : 0), 255])
    const out = denoisePixels(src, 20, 20, 1)
    const at = (x: number, y: number): number => out[(y * 20 + x) * 4]
    expect(Math.abs(at(5, 5) - at(6, 5))).toBeLessThan(3)
    expect(at(10, 10) - at(9, 10)).toBeGreaterThan(130)
    expect(Math.abs(at(0, 0) - at(1, 0))).toBeLessThan(3)
  })

  it('keeps transparency and does not darken the edge of a dark cut-out', () => {
    const src = image(10, 10, (x) => (x < 5 ? [20, 255] : [0, 0]))
    expect(denoisePixels(src, 10, 10, 1)).toEqual(src)
  })
})
