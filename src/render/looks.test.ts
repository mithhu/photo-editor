import { describe, expect, it } from 'vitest'
import { applyLUT } from '../utils/lutApply'
import { getLook, LOOK_SIZE, lookAsLUT, type LookId } from './looks'

/** Colours as they came out of Apple Photos, in sRGB */
const MEASURED: Record<LookId, [from: number[], to: number[]][]> = {
  vivid: [
    [[0, 0, 0], [3, 4, 6]],
    [[128, 128, 128], [151, 152, 154]],
    [[255, 255, 255], [235, 235, 235]],
    [[224, 176, 144], [237, 187, 149]],
    [[64, 128, 192], [0, 144, 199]],
  ],
  'vivid-warm': [
    [[128, 128, 128], [164, 137, 125]],
    [[224, 176, 144], [245, 183, 145]],
  ],
  'vivid-cool': [
    [[128, 128, 128], [118, 147, 161]],
    [[224, 176, 144], [230, 192, 172]],
  ],
}

describe('Vivid filters', () => {
  it('have a value for every step', () => {
    for (const id of Object.keys(MEASURED) as LookId[]) expect(getLook(id)).toHaveLength(LOOK_SIZE ** 3 * 3)
  })

  it('give the colours measured in Apple Photos', () => {
    for (const [id, colours] of Object.entries(MEASURED) as [LookId, [number[], number[]][]][]) {
      for (const [from, to] of colours) {
        const pixel = new Uint8ClampedArray([...from, 255])
        applyLUT(pixel, lookAsLUT(id))
        for (let c = 0; c < 3; c++) expect(Math.abs(pixel[c] - to[c]), `${id} ${from}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('never make a lighter grey darker', () => {
    for (const id of Object.keys(MEASURED) as LookId[]) {
      const look = getLook(id)
      const greys = Array.from({ length: LOOK_SIZE }, (_, i) => {
        const at = i * (1 + LOOK_SIZE + LOOK_SIZE ** 2) * 3
        return look[at] + look[at + 1] + look[at + 2]
      })
      for (let i = 1; i < greys.length; i++) expect(greys[i]).toBeGreaterThanOrEqual(greys[i - 1])
    }
  })
})
