import { describe, expect, it } from 'vitest'
import { addPointInWidestGap, nudgePoint } from './curvesUtils'

const POINTS: [number, number][] = [[0, 0], [0.25, 0.5], [1, 1]]

describe('nudgePoint', () => {
  it('moves one point', () => {
    expect(nudgePoint(POINTS, 1, 0.25, -0.25)).toEqual([[0, 0], [0.5, 0.25], [1, 1]])
  })

  it('stops at the neighbours and the edges', () => {
    expect(nudgePoint(POINTS, 1, 5, 5)[1]).toEqual([1, 1])
    expect(nudgePoint(POINTS, 1, -5, -5)[1]).toEqual([0, 0])
    expect(nudgePoint(POINTS, 0, -1, -1)[0]).toEqual([0, 0])
  })
})

describe('addPointInWidestGap', () => {
  it('splits the widest gap', () => {
    expect(addPointInWidestGap(POINTS)).toEqual([[0, 0], [0.25, 0.5], [0.625, 0.75], [1, 1]])
    expect(addPointInWidestGap([[0, 0], [1, 1]])).toEqual([[0, 0], [0.5, 0.5], [1, 1]])
  })
})
