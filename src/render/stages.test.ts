import { describe, expect, it } from 'vitest'
import { boxBlur, boxesForGaussian } from '../utils/blur'

/** Opaque grey image from one value per pixel. */
const grey = (values: number[]): Uint8ClampedArray => new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255]))
const red = (data: Uint8ClampedArray): number[] => Array.from({ length: data.length / 4 }, (_, i) => data[i * 4])

describe('boxBlur', () => {
  it.each([1, 3, 50])('leaves a constant image unchanged at radius %i', (radius) => {
    const data = new Uint8ClampedArray(7 * 5 * 4).fill(123)
    boxBlur(data, 7, 5, radius)
    expect(new Set(data)).toEqual(new Set([123]))
  })

  it('averages the neighbours, using only pixels that exist at the edges', () => {
    const row = grey([0, 30, 60, 90, 120])
    boxBlur(row, 5, 1, 1)
    expect(red(row)).toEqual([15, 30, 60, 90, 105])

    const column = grey([0, 30, 60, 90, 120])
    boxBlur(column, 1, 5, 1)
    expect(red(column)).toEqual([15, 30, 60, 90, 105])
  })

  it('spreads a single point evenly over a square', () => {
    const values = new Array<number>(49).fill(0)
    values[3 * 7 + 3] = 90
    const data = grey(values)
    boxBlur(data, 7, 7, 1)
    red(data).forEach((v, i) => {
      const x = i % 7, y = Math.floor(i / 7)
      const inside = Math.abs(x - 3) <= 1 && Math.abs(y - 3) <= 1
      expect(v).toBe(inside ? 10 : 0)
    })
  })

  it('becomes the mean of the image when the radius is larger than it', () => {
    const data = grey([0, 100, 50, 250, 20, 180])
    boxBlur(data, 3, 2, 40)
    expect(new Set(red(data))).toEqual(new Set([100]))
  })

  it('blurs each channel on its own', () => {
    const data = new Uint8ClampedArray([200, 0, 0, 255, 0, 100, 0, 255])
    boxBlur(data, 2, 1, 1)
    expect([...data]).toEqual([100, 50, 0, 255, 100, 50, 0, 255])
  })

  it('does not darken pixels next to erased areas', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 0, 200, 100, 50, 255, 200, 100, 50, 255])
    boxBlur(data, 3, 1, 1)
    expect([...data.slice(4, 7)]).toEqual([200, 100, 50])
  })
})

describe('boxesForGaussian', () => {
  it.each([1, 3, 8, 15, 20])('spreads about as far as a %ipx Gaussian blur', (sigma) => {
    const { radius, passes } = boxesForGaussian(sigma)
    const spread = Math.sqrt((passes * radius * (radius + 1)) / 3)
    expect(Math.abs(spread - sigma) / sigma).toBeLessThan(0.2)
  })
})
