import { describe, expect, it } from 'vitest'
import { createNumbers, eveningScene } from '../engine/testPictures'
import { noiseLevel, noiseOfTiles } from './noiseLevel'

const level = (pixels: Uint8ClampedArray, w: number, h: number): number => noiseLevel(noiseOfTiles(pixels, w, h))

describe('noiseLevel', () => {
  it('rises with the grain', () => {
    const [clean, some, lots] = [0, 14, 40].map((grain) => level(eveningScene(400, 300, grain), 400, 300))
    expect(clean).toBeLessThan(0.8)
    expect(some).toBeGreaterThan(clean + 0.5)
    expect(lots).toBeGreaterThan(some * 2)
  })

  it('does not take texture for grain', () => {
    const next = createNumbers(3)
    const grass = new Uint8ClampedArray(300 * 300 * 4)
    for (let i = 0; i < grass.length; i += 4) {
      const shade = 0.5 + next() * 0.5
      grass.set([90 * shade, 96 * shade, 88 * shade, 255], i)
    }
    expect(level(grass, 300, 300)).toBeLessThan(3)
    const grey = grass.map((v, i) => (i % 4 === 3 ? 255 : grass[i - (i % 4)]))
    expect(level(grey, 300, 300)).toBeLessThanOrEqual(1)
  })

  it('says nothing about photos too small, black or see-through', () => {
    expect(level(eveningScene(40, 40, 60), 40, 40)).toBe(0)
    expect(level(new Uint8ClampedArray(300 * 300 * 4), 300, 300)).toBe(0)
  })
})
