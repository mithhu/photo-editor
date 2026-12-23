import { describe, expect, it } from 'vitest'
import { moveCrop, resizeCrop } from './cropFrame'

const box = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 }
const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

describe('resizeCrop', () => {
  it('moves only the dragged sides of a free crop', () => {
    const { x, y, w, h } = resizeCrop(box, 'se', 0.1, -0.1, null)
    expect([x, y]).toEqual([0.2, 0.2])
    expect(w).toBeCloseTo(0.5)
    expect(h).toBeCloseTo(0.3)
    const nw = resizeCrop(box, 'nw', 0.1, 0.1, null)
    expect(nw.x + nw.w).toBeCloseTo(0.6)
    expect(nw.y + nw.h).toBeCloseTo(0.6)
  })

  it('keeps its shape and stays inside the photo however far it is dragged', () => {
    for (const shape of [0.5, 1, 1.8]) {
      const start = { x: 0.3, y: 0.3, w: 0.2 * shape, h: 0.2 }
      for (const handle of HANDLES) {
        for (const [dx, dy] of [[2, 0.1], [-2, 0.1], [0.1, 2], [0.1, -2], [0.05, 0.02]]) {
          const c = resizeCrop(start, handle, dx, dy, shape)
          expect(c.w / c.h).toBeCloseTo(shape)
          expect(Math.min(c.x, c.y)).toBeGreaterThanOrEqual(0)
          expect(Math.max(c.x + c.w, c.y + c.h)).toBeLessThanOrEqual(1 + 1e-9)
          expect(Math.min(c.w, c.h)).toBeGreaterThan(0.04)
        }
      }
    }
  })
})

it('moveCrop stops at the edges', () => {
  expect(moveCrop(box, 5, -5)).toEqual({ ...box, x: 0.6, y: 0 })
})
