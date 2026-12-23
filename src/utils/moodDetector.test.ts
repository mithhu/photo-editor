import { describe, expect, it } from 'vitest'
import { smileScore } from './moodDetector'

interface Mouth {
  /** Relative to the distance between the outer eye corners */
  width: number
  /** How far the corners are above the upper lip's edge, relative to the mouth's width */
  corners: number
  open?: number
}

/** The landmarks the score looks at, for a face 200 pixels wide, then scaled and turned */
function face({ width, corners, open = 0 }: Mouth, scale = 1, degrees = 0): { x: number; y: number }[] {
  const mouth = width * 90
  const points: Record<number, [number, number]> = {
    10: [0, -110], 152: [0, 110], 33: [-45, -30], 263: [45, -30],
    61: [-mouth / 2, 50 - corners * mouth], 291: [mouth / 2, 50 - corners * mouth],
    13: [0, 50], 14: [0, 50 + open * mouth],
  }
  const angle = (degrees * Math.PI) / 180
  const landmarks = Array.from({ length: 468 }, () => ({ x: 0, y: 0 }))
  for (const [i, [x, y]] of Object.entries(points)) {
    landmarks[Number(i)] = {
      x: 500 + scale * (x * Math.cos(angle) - y * Math.sin(angle)),
      y: 400 + scale * (x * Math.sin(angle) + y * Math.cos(angle)),
    }
  }
  return landmarks
}

const BROAD_SMILE: Mouth = { width: 0.71, corners: 0.07, open: 0.17 }

describe('smileScore', () => {
  it('knows a broad smile, a closed smile, a resting mouth and a frown', () => {
    expect(smileScore(face(BROAD_SMILE))).toBeGreaterThan(0.6)
    expect(smileScore(face({ width: 0.66, corners: 0.04 }))).toBeGreaterThan(0.35)
    expect(Math.abs(smileScore(face({ width: 0.56, corners: -0.01 })))).toBeLessThan(0.12)
    expect(smileScore(face({ width: 0.52, corners: -0.1 }))).toBeLessThan(-0.4)
  })

  it('does not take an open mouth for a smile or a frown', () => {
    expect(Math.abs(smileScore(face({ width: 0.5, corners: -0.12, open: 0.6 })))).toBeLessThan(0.25)
  })

  it.each([[0.1, 0], [8, 0], [1, 30], [1, -45], [3, 90], [1, 180]])('is the same at %f times the size and %i degrees', (scale, degrees) => {
    for (const mouth of [BROAD_SMILE, { width: 0.52, corners: -0.1 }]) {
      expect(smileScore(face(mouth, scale, degrees))).toBeCloseTo(smileScore(face(mouth)), 5)
    }
  })
})
