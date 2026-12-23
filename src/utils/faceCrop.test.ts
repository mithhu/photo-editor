import { describe, expect, it, vi } from 'vitest'
import { boxesFromFaces, computePortraitCrop } from './faceCrop'

vi.mock('./beautyPipeline', () => ({ getFaces: vi.fn() }))

describe('boxesFromFaces', () => {
  it('wraps all points of each face', () => {
    const face = { keypoints: [{ x: 30, y: 50 }, { x: 10, y: 20 }, { x: 25, y: 80 }] }
    expect(boxesFromFaces([face])).toEqual([{ topLeft: [10, 20], bottomRight: [30, 80] }])
  })
})

describe('computePortraitCrop', () => {
  it('keeps the whole face inside a 3:4 crop', () => {
    const crop = computePortraitCrop([{ topLeft: [400, 300], bottomRight: [500, 420] }], 1000, 800)!
    expect((crop.w * 1000) / (crop.h * 800)).toBeCloseTo(3 / 4)
    expect(crop.x * 1000).toBeLessThanOrEqual(400)
    expect((crop.x + crop.w) * 1000).toBeGreaterThanOrEqual(500)
    expect((crop.y + crop.h) * 800).toBeGreaterThanOrEqual(420)
  })
})
