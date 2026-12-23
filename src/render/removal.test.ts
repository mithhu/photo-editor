import { describe, expect, it } from 'vitest'
import { maskBounds, planArea, strokeBounds, TOO_BIG } from './removalArea'
import { countChanged, packPatch, toRemoveOp, unpackPatch } from './removalPatch'

const PHOTO = { w: 1000, h: 800 }

describe('strokeBounds', () => {
  it('covers the painted line and stops at the photo edge', () => {
    expect(strokeBounds([{ x: 100, y: 100 }, { x: 200, y: 150 }], 10, PHOTO)).toEqual({ x: 90, y: 90, w: 120, h: 70 })
    expect(strokeBounds([{ x: 5, y: 795 }], 10, PHOTO)).toEqual({ x: 0, y: 785, w: 15, h: 15 })
  })

  it('is null for paint outside the photo', () => {
    expect(strokeBounds([{ x: -50, y: 100 }], 10, PHOTO)).toBeNull()
  })
})

describe('maskBounds', () => {
  it('scales a small mask up to the photo', () => {
    const mask = new Uint8Array(100 * 80)
    mask[20 * 100 + 30] = 255
    mask[21 * 100 + 31] = 255
    expect(maskBounds(mask, { w: 100, h: 80 }, PHOTO)).toEqual({ x: 300, y: 200, w: 20, h: 20 })
    expect(maskBounds(new Uint8Array(8000), { w: 100, h: 80 }, PHOTO)).toBeNull()
  })
})

describe('planArea', () => {
  const big = { w: 6000, h: 4000 }

  it('adds surroundings within the photo', () => {
    expect(planArea({ x: 0, y: 500, w: 100, h: 50 }, PHOTO, 100e6)).toEqual({ area: { x: 0, y: 400, w: 200, h: 250 } })
  })

  it('refuses areas that would take too much memory, sooner on phones', () => {
    const hole = { x: 1000, y: 1000, w: 2500, h: 2000 }
    expect(planArea(hole, big, 100e6)).toHaveProperty('area')
    expect(planArea(hole, big, 16e6)).toEqual({ problem: TOO_BIG })
    expect(planArea({ x: 0, y: 0, ...big }, big, 100e6)).toEqual({ problem: TOO_BIG })
  })

  it('uses fewer surroundings for a big area', () => {
    const plan = planArea({ x: 1500, y: 1000, w: 3000, h: 2000 }, big, 100e6)
    if (!('area' in plan)) throw new Error('expected an area')
    expect(plan.area.w * plan.area.h).toBeLessThanOrEqual(18e6)
    expect(plan.area.w).toBeGreaterThan(3000)
  })
})

describe('packPatch', () => {
  const w = 7, h = 5
  const data = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i % 251)
  const changed = new Uint8Array(w * h)
  for (const [x, y] of [[2, 1], [3, 1], [5, 1], [2, 3], [4, 3]]) changed[y * w + x] = 1

  it('stores only the changed pixels and puts them back in place', () => {
    const patch = packPatch(data, changed, w, h)!
    expect(patch).toMatchObject({ x: 2, y: 1, width: 4, height: 3 })
    expect(patch.pixels.byteLength).toBe(5 * 4)
    const target = new Uint8ClampedArray(4 * 3 * 4).fill(255)
    unpackPatch(patch, target)
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 4; x++) {
        const from = ((y + 1) * w + x + 2) * 4
        const expected = changed[from / 4] ? [...data.slice(from, from + 4)] : [255, 255, 255, 255]
        expect([...target.slice((y * 4 + x) * 4, (y * 4 + x) * 4 + 4)]).toEqual(expected)
      }
    }
  })

  it('is null when nothing changed', () => {
    expect(packPatch(data, new Uint8Array(w * h), w, h)).toBeNull()
  })

  it('records its place as fractions of the photo', () => {
    const op = toRemoveOp(packPatch(data, changed, w, h)!, { x: 98, y: 199 }, PHOTO)
    expect(op).toMatchObject({ type: 'remove', x: 0.1, y: 0.25, w: 0.004, width: 4, height: 3 })
  })
})

describe('countChanged', () => {
  it('counts only pixels that look different, inside the patch', () => {
    const before = new Uint8ClampedArray(4 * 2 * 4).fill(100)
    const after = before.slice()
    after[0] = 180
    after[4 * 5 + 1] = 90
    after[4 * 6 + 2] = 40
    const changed = Uint8Array.from([1, 1, 0, 0, 0, 1, 1, 0])
    const patch = packPatch(after, changed, 4, 2)!
    const area = new Uint8ClampedArray(patch.width * patch.height * 4).fill(100)
    expect(countChanged(patch, area)).toBe(2)
  })
})
