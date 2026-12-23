import { describe, expect, it } from 'vitest'
import { buildCurveLUT } from './curvesUtils'

describe('buildCurveLUT', () => {
  it('changes nothing for a straight diagonal', () => {
    expect([...buildCurveLUT([[0, 0], [1, 1]])]).toEqual(Array.from({ length: 256 }, (_, i) => i))
  })

  it('goes through its points and never turns back', () => {
    const lut = buildCurveLUT([[0, 0], [0.4, 0.6], [1, 1]])
    expect(Math.abs(lut[102] - 153)).toBeLessThanOrEqual(1)
    for (let i = 1; i < 256; i++) expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1])
  })

  it('stays flat outside the first and last point', () => {
    for (const points of [[[0.2, 0.3], [0.8, 0.7]], [[0.2, 0.3], [0.5, 0.4], [0.8, 0.7]]] as [number, number][][]) {
      const lut = buildCurveLUT(points)
      expect([lut[0], lut[50]]).toEqual([77, 77])
      expect(lut[255]).toBe(Math.round(0.7 * 255))
    }
  })
})
