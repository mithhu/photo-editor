import { beforeAll, describe, expect, it } from 'vitest'
import { isEngineCurrent, readEngine } from '../../scripts/engine-files.js'
import { denoisePixels } from '../utils/denoisePixels'
import { inpaint } from '../utils/inpaint'
import { applyLUT } from '../utils/lutApply'
import { Engine } from './engine'
import { circleMask, createNumbers, eveningScene, largestDifference, warmLook } from './testPictures'

let engine: Engine
beforeAll(async () => {
  engine = new Engine((await WebAssembly.instantiate(readEngine())).instance)
})

const reduce = (src: Uint8ClampedArray, width: number, strength: number, from = 0, to = src.length / 4 / width): Uint8ClampedArray => {
  const out = new Uint8ClampedArray((to - from) * width * 4)
  engine.denoise(src, width, from, to, strength, out)
  return out
}

/** Every value possible, with see-through and half see-through pixels */
function noise(width: number, height: number): Uint8ClampedArray {
  const next = createNumbers(7)
  return Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? [0, 90, 255, 255][Math.floor(next() * 4)] : next() * 256))
}

describe('the Rust engine', () => {
  it('was compiled from the Rust code as it is now', () => {
    expect(isEngineCurrent(), 'run pnpm build:engine').toBe(true)
  })

  it.each([0.1, 0.5, 1])('reduces noise like the TypeScript version at strength %s', (strength) => {
    // Widths that leave 0 to 3 pixels after the groups of four
    for (const width of [1, 2, 64, 65, 66, 67]) {
      for (const src of [eveningScene(width, 40), noise(width, 40)]) {
        expect(largestDifference(reduce(src, width, strength), denoisePixels(src, width, 40, strength)), `width ${width}`).toBeLessThanOrEqual(1)
      }
    }
  })

  it('leaves no seam between bands', () => {
    const src = noise(50, 60)
    const whole = reduce(src, 50, 1)
    const row = 50 * 4
    // Rows 20 to 35, with the three rows around them that they need
    expect(reduce(src.slice(17 * row, 38 * row), 50, 1, 3, 18)).toEqual(whole.slice(20 * row, 35 * row))
    expect(denoisePixels(src, 50, 60, 1, 20, 35)).toEqual(denoisePixels(src, 50, 60, 1).slice(20 * row, 35 * row))
  })

  it('applies looks like the TypeScript version', () => {
    const look = warmLook(17)
    const stretched = { ...look, domainMin: [-0.2, 0, 0.1], domainMax: [1.4, 0.8, 1] }
    // Values outside 0 to 1 must be limited, not wrapped around
    const wild = { ...look, data: look.data.map((v) => v * 3 - 1) }
    for (const lut of [look, stretched, wild]) {
      const slow = noise(333, 1000), fast = slow.slice()
      applyLUT(slow, lut)
      applyLUT(fast, lut, engine)
      expect(largestDifference(slow, fast)).toBeLessThanOrEqual(1)
    }
  })

  it('removes objects with exactly the same result', () => {
    const pictures: [string, number, number, Uint8ClampedArray, number][] = [
      ['a scene', 260, 200, eveningScene(260, 200), 40],
      ['a see-through picture', 120, 110, noise(120, 110), 20],
      // Too many patches for a full search at full size
      ['a big hole', 520, 480, eveningScene(520, 480), 170],
    ]
    for (const [name, width, height, data, radius] of pictures) {
      const input = { data, mask: circleMask(width, height, radius), width, height, seed: 5 }
      const slow = inpaint(input), fast = inpaint({ ...input, engine })
      expect(largestDifference(slow.data, fast.data), name).toBe(0)
      expect(fast.changed).toEqual(slow.changed)
    }
    // The slow half takes over 5 seconds on GitHub's machines
  }, 30_000)
})
