import { describe, expect, it } from 'vitest'
import { COLLAGE_LAYOUTS } from '../data/collageLayouts'
import { addPhotos, cellPixels, CENTERED, changeCellCount, collageSize, emptyPlacement, movePhoto, placeWaiting, visiblePart } from './collage'

const LIMITS = { maxDimension: 16384, maxPixels: 100_000_000 }

describe('placing photos', () => {
  it('never loses a photo when the layout changes, and brings them back in order', () => {
    const nine = addPhotos(emptyPlacement<string>(9), [...'abcdefghi'], 0)
    const two = changeCellCount(nine, 2)
    expect(two).toEqual({ cells: ['a', 'b'], waiting: [...'cdefghi'] })
    expect(changeCellCount(two, 9)).toEqual(nine)
  })

  it('moves photos into empty cells before they have to wait', () => {
    expect(changeCellCount({ cells: ['a', null, 'c', 'd'], waiting: [] }, 2)).toEqual({ cells: ['a', 'c'], waiting: ['d'] })
  })

  it('replaces the chosen cell and puts further photos where there is room', () => {
    expect(addPhotos({ cells: ['a', null, 'c'], waiting: [] }, ['x', 'y', 'z'], 2)).toEqual({ cells: ['a', 'y', 'x'], waiting: ['z'] })
  })

  it('swaps a waiting photo with one in the collage', () => {
    expect(placeWaiting({ cells: ['a', 'b'], waiting: ['c', 'd'] }, 1, 0)).toEqual({ cells: ['d', 'b'], waiting: ['c', 'a'] })
    expect(placeWaiting({ cells: ['a', null], waiting: ['c', 'd'] }, 0, 1)).toEqual({ cells: ['a', 'c'], waiting: ['d'] })
  })
})

describe('geometry', () => {
  it.each(COLLAGE_LAYOUTS.map((l) => [l.name, l] as const))('%s covers the whole collage once', (_name, { cells }) => {
    for (let x = 0.01; x < 1; x += 0.035) {
      for (let y = 0.01; y < 1; y += 0.035) {
        expect(cells.filter((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)).toHaveLength(1)
      }
    }
  })

  it('keeps the shape of the photo', () => {
    for (const photo of [{ w: 4000, h: 3000 }, { w: 500, h: 1500 }]) {
      for (const cell of [{ w: 300, h: 100 }, { w: 100, h: 300 }]) {
        const part = visiblePart(photo, cell, { zoom: 1.7, x: 0.2, y: 1 })
        expect(part.w / part.h).toBeCloseTo(cell.w / cell.h)
        expect(part.x + part.w).toBeLessThanOrEqual(photo.w + 1e-6)
        expect(part.y + part.h).toBeCloseTo(photo.h)
      }
    }
  })

  it('follows the pointer and stops at the edge of the photo', () => {
    const photo = { w: 200, h: 100 }, cell = { w: 100, h: 100 }
    expect(movePhoto(CENTERED, photo, cell, 25, 40)).toEqual({ zoom: 1, x: 0.25, y: 0.5 })
    expect(movePhoto(CENTERED, photo, cell, -500, 0).x).toBe(1)
  })

  it('has the same proportions at every size', () => {
    const cell = { x: 0.5, y: 0, w: 0.5, h: 0.5 }
    const small = cellPixels(cell, { w: 400, h: 500 }, 10), large = cellPixels(cell, { w: 1600, h: 2000 }, 10)
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(large[k]).toBeCloseTo(small[k] * 4)
  })

  it('is as large as its sharpest photo needs, within the limits', () => {
    const base = { w: 1080, h: 1080 }, cell = { x: 0, y: 0, w: 1, h: 1 }
    const size = (photo: { w: number; h: number }, limits = LIMITS) => collageSize(base, [{ photo, cell, view: CENTERED }], 0, limits)
    expect(size({ w: 500, h: 500 })).toEqual(base)
    expect(size({ w: 3000, h: 2160 })).toEqual({ w: 2160, h: 2160 })
    expect(size({ w: 9000, h: 9000 })).toEqual({ w: 4096, h: 4096 })
    expect(size({ w: 9000, h: 9000 }, { maxDimension: 4096, maxPixels: 4_000_000 }).w).toBe(2000)
  })
})
