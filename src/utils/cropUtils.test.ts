import { describe, expect, it } from 'vitest'
import { setCropSide } from './cropUtils'

describe('setCropSide', () => {
  const crop = { x: 0.2, y: 0.1, w: 0.5, h: 0.6 }

  it('changes the side asked for', () => {
    expect(setCropSide(crop, 'x', 0.3)).toEqual({ ...crop, x: 0.3 })
    expect(setCropSide(crop, 'h', 0.4)).toEqual({ ...crop, h: 0.4 })
  })

  it('never leaves the photo', () => {
    expect(setCropSide(crop, 'x', 0.75)).toEqual({ ...crop, x: 0.75, w: 0.25 })
    expect(setCropSide(crop, 'w', 1)).toEqual({ ...crop, x: 0, w: 1 })
    expect(setCropSide(crop, 'y', 5)).toMatchObject({ y: 0.99 })
    expect(setCropSide(crop, 'h', 0).h).toBeGreaterThan(0)
  })
})
