import { describe, expect, it } from 'vitest'
import { gradientLine } from './backgroundReplace'

describe('gradientLine', () => {
  it('runs like a CSS gradient', () => {
    const at = (w: number, h: number, angle: number): number[] => Object.values(gradientLine(w, h, angle)).map((v) => Math.round(v) + 0)
    expect(at(300, 100, 0)).toEqual([150, 100, 150, 0])
    expect(at(300, 100, 90)).toEqual([0, 50, 300, 50])
    expect(at(300, 100, 180)).toEqual([150, 0, 150, 100])
    // Corner to corner in a square
    expect(at(100, 100, 135)).toEqual([0, 0, 100, 100])
  })
})
