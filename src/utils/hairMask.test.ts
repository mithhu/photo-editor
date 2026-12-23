import { describe, expect, it } from 'vitest'
import type { FaceKeypoint } from '../types'
import { FACE_REGIONS } from './faceMesh'
import { findHair, hairAt } from './hairMask'

type Colour = [number, number, number]
const SIZE = 200
const face = { cx: 100, cy: 120, rx: 36, ry: 46 }
const SKIN: Colour = [224, 180, 156]

/** A flat drawing of a head: background, a round head of hair, a face in it */
function portrait(hair: Colour, background: Colour): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const inFace = Math.hypot((x - face.cx) / face.rx, (y - face.cy) / face.ry) < 1
      const inHair = Math.hypot((x - 100) / 54, (y - 95) / 62) < 1
      data.set([...(inFace ? SKIN : inHair ? hair : background), 255], (y * SIZE + x) * 4)
    }
  }
  return data
}

const keypoints: FaceKeypoint[] = Array.from({ length: 478 }, () => ({ x: face.cx, y: face.cy }))
FACE_REGIONS.faceOval.forEach((index, i, all) => {
  const angle = (i / all.length) * Math.PI * 2 - Math.PI / 2
  keypoints[index] = { x: face.cx + Math.cos(angle) * face.rx, y: face.cy + Math.sin(angle) * face.ry }
})
;[70, 63, 105, 66, 107, 336, 296, 334, 293, 300].forEach((index, i) => { keypoints[index] = { x: 76 + i * 5.3, y: 100 } })
;[50, 280, 205, 425].forEach((index, i) => { keypoints[index] = { x: i % 2 ? 118 : 82, y: 130 } })
keypoints[199] = { x: 100, y: 155 }

const find = (hair: Colour, background: Colour): ((x: number, y: number) => number) | null => {
  const mask = findHair(portrait(hair, background), SIZE, SIZE, keypoints, face)
  return mask && ((x, y) => hairAt(mask, x / SIZE, y / SIZE))
}

describe('findHair', () => {
  it.each<[string, Colour, Colour]>([
    ['brown hair on grey', [96, 66, 42], [190, 190, 196]],
    ['black hair on blue', [28, 24, 24], [90, 130, 190]],
    ['blond hair on green', [196, 164, 96], [70, 110, 60]],
  ])('finds %s and leaves the rest', (_name, hair, background) => {
    const at = find(hair, background)!
    expect(at(100, 55)).toBeGreaterThan(0.8)
    expect(at(55, 90)).toBeGreaterThan(0.8)
    for (const [x, y] of [[100, 15], [20, 60], [180, 60], [100, 120], [85, 104], [100, 180]]) expect(at(x, y)).toBeLessThan(0.05)
  })

  it('finds nothing on a bald head', () => {
    expect(find(SKIN, [190, 190, 196])).toBeNull()
  })

  it('leaves hair alone that can not be told from the background', () => {
    expect(find([30, 27, 25], [24, 24, 26])).toBeNull()
  })
})
