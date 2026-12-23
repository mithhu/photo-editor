import { describe, expect, it } from 'vitest'
import type { Mask } from '../components/MaskPanel'
import { maskHandles, moveMaskHandle } from './maskHandles'

const mask = (changes: Partial<Mask>): Mask => ({
  id: 1, type: 'linear', centerX: 0.5, centerY: 0.5, radiusX: 0.3, radiusY: 0.3, feather: 0.5,
  startX: 0.2, startY: 0.4, endX: 0.6, endY: 0.4, brightness: 0, contrast: 0, saturation: 0, invert: false, ...changes,
})

describe('moveMaskHandle', () => {
  it('moves the centre of a radial mask, within the picture', () => {
    expect(moveMaskHandle(mask({ type: 'radial' }), 'centre', { x: 0.3, y: 1.4 })).toEqual({ centerX: 0.3, centerY: 1 })
  })

  it('moves one end of a linear mask', () => {
    expect(moveMaskHandle(mask({}), 'end', { x: 0.9, y: 0.1 })).toEqual({ endX: 0.9, endY: 0.1 })
  })

  it('moves a linear mask as a whole and stops at the edge without changing its shape', () => {
    const start = mask({})
    const moved = mask(moveMaskHandle(start, 'centre', { x: 0.95, y: 0.7 }))
    expect(moved.endX).toBeCloseTo(1)
    expect(moved.startX).toBeCloseTo(0.6)
    expect(moved.startY).toBeCloseTo(0.7)
    expect(moved.endY).toBeCloseTo(0.7)
    expect(maskHandles(moved)[0].at.x).toBeCloseTo(0.8)
  })
})
