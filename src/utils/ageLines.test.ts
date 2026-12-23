import { describe, expect, it } from 'vitest'
import { findCreases } from './ageLines'

const landmarks = (turn: number, scale: number) => Array.from({ length: 478 }, (_, i) => {
  // Not a real face, but every landmark has a place of its own
  const x = i === 33 ? -40 : i === 263 ? 40 : i === 234 ? -70 : i === 454 ? 70 : ((i * 37) % 120) - 60
  const y = i === 33 || i === 263 || i === 234 || i === 454 ? 0 : ((i * 53) % 160) - 80
  return { x: 300 + scale * (x * Math.cos(turn) - y * Math.sin(turn)), y: 300 + scale * (x * Math.sin(turn) + y * Math.cos(turn)) }
})

describe('findCreases', () => {
  it('turns and grows with the face', () => {
    const upright = findCreases(landmarks(0, 1), 0.8)
    const turned = findCreases(landmarks(Math.PI / 2, 2), 0.8)
    expect(turned).toHaveLength(upright.length)
    upright.forEach((crease, i) => {
      expect(turned[i].width).toBeCloseTo(crease.width * 2)
      const [a, b] = [crease.points[5], turned[i].points[5]]
      expect(b.x).toBeCloseTo(300 - 2 * (a.y - 300))
      expect(b.y).toBeCloseTo(300 + 2 * (a.x - 300))
    })
  })

  it('has no lines for a face without a size', () => {
    expect(findCreases(landmarks(0, 0), 1)).toEqual([])
  })
})
