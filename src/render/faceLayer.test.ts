import { describe, expect, it } from 'vitest'
import { faceArea } from './faceLayer'

const photo = { w: 1000, h: 800 }

describe('faceArea', () => {
  it('leaves room around the face for effects and the margin', () => {
    expect(faceArea({ cx: 500, cy: 400, rx: 100, ry: 120 }, photo, 20, false)).toEqual({ x: 345, y: 218, w: 310, h: 364 })
  })

  it('includes the hair when asked', () => {
    const plain = faceArea({ cx: 500, cy: 400, rx: 100, ry: 100 }, photo, 0, false)!
    const hair = faceArea({ cx: 500, cy: 400, rx: 100, ry: 100 }, photo, 0, true)!
    expect(hair.y).toBeLessThan(plain.y)
    expect(hair.y + hair.h).toBe(plain.y + plain.h)
  })

  it('stays inside the photo', () => {
    expect(faceArea({ cx: 10, cy: 790, rx: 100, ry: 100 }, photo, 5, false)).toEqual({ x: 0, y: 650, w: 150, h: 150 })
    expect(faceArea({ cx: -500, cy: 100, rx: 50, ry: 50 }, photo, 5, false)).toBeNull()
  })
})
