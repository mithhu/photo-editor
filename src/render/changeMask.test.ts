import { describe, expect, it } from 'vitest'
import { writeChangeMask } from './changeMask'

const W = 120, H = 100

function image(value: (x: number, y: number) => [number, number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(W * H * 4)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(value(x, y), (y * W + x) * 4)
  return data
}

const alphaAt = (d: Uint8ClampedArray, x: number, y: number): number => d[(y * W + x) * 4 + 3]
const gray = (): [number, number, number, number] => [100, 100, 100, 255]

describe('writeChangeMask', () => {
  it('hides a photo that did not change', () => {
    const after = image(gray)
    writeChangeMask(image(gray), after, W, H)
    expect(after.filter((_, i) => i % 4 === 3).every((a) => a === 0)).toBe(true)
  })

  it('ignores rounding noise', () => {
    const after = image(() => [101, 99, 100, 255])
    writeChangeMask(image(gray), after, W, H)
    expect(alphaAt(after, 50, 50)).toBe(0)
  })

  it('covers a changed area, fades around it and leaves the rest clear', () => {
    const after = image((x, y) => (x >= 50 && x < 70 && y >= 40 && y < 60 ? [200, 100, 100, 255] : gray()))
    writeChangeMask(image(gray), after, W, H)
    expect(alphaAt(after, 50, 40)).toBe(255)
    expect(alphaAt(after, 60, 50)).toBe(255)
    const edge = Array.from({ length: 12 }, (_, i) => alphaAt(after, 49 - i, 50))
    expect(edge[0]).toBe(255)
    expect(edge.some((a) => a > 0 && a < 255)).toBe(true)
    expect([...edge].sort((a, b) => b - a)).toEqual(edge)
    expect(edge[11]).toBe(0)
    expect(alphaAt(after, 5, 5)).toBe(0)
    expect([...after.slice((50 * W + 60) * 4, (50 * W + 60) * 4 + 3)]).toEqual([200, 100, 100])
  })

  it('closes small gaps so the old position cannot show through', () => {
    const after = image((x) => (x >= 40 && x < 80 && x % 8 === 0 ? [0, 0, 0, 255] : gray()))
    writeChangeMask(image(gray), after, W, H)
    for (let x = 40; x <= 72; x++) expect(alphaAt(after, x, 50)).toBe(255)
  })

  it('covers changes that touch the border', () => {
    const after = image((x) => (x < 20 ? [0, 0, 0, 255] : gray()))
    writeChangeMask(image(gray), after, W, H)
    expect(alphaAt(after, 0, 0)).toBe(255)
    expect(alphaAt(after, 0, H - 1)).toBe(255)
  })

  it('takes nothing away from a solid photo', () => {
    expect(writeChangeMask(image(gray), image(() => [200, 0, 0, 255]), W, H)).toBeNull()
  })

  it('removes the old outline of a cut-out that got smaller', () => {
    const cutout = (edge: number) => image((x) => [100, 100, 100, x < edge ? 255 : 0])
    const after = cutout(50)
    const remove = writeChangeMask(cutout(60), after, W, H)!
    // Solid before, see-through now: take the photo away and add nothing
    expect(alphaAt(remove, 55, 50)).toBe(255)
    expect(alphaAt(after, 55, 50)).toBe(0)
    expect(alphaAt(after, 49, 50)).toBe(255)
    expect(alphaAt(remove, 10, 50)).toBe(0)
    expect(alphaAt(after, 10, 50)).toBe(0)
  })

  it('leaves see-through areas alone where nothing changed', () => {
    const photo = () => image((x) => [100, 100, 100, x < 30 ? 0 : 128])
    const after = photo()
    const remove = writeChangeMask(photo(), after, W, H)!
    expect(remove.every((v) => v === 0)).toBe(true)
    expect(after.filter((_, i) => i % 4 === 3).every((a) => a === 0)).toBe(true)
  })

  it('scales its margins with the working resolution', () => {
    const after = image((x) => (x === 60 ? [0, 0, 0, 255] : gray()))
    writeChangeMask(image(gray), after, W, H, { unit: 3, photoWidth: 40, photoHeight: 33 })
    expect(alphaAt(after, 60 - 6, 50)).toBe(255)
  })
})
