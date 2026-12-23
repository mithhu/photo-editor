import { describe, expect, it } from 'vitest'
import { applyLUT } from './lutApply'
import { parseCubeLUT } from './lutParser'

const apply = (cube: string, color: number[]): number[] => {
  const pixel = new Uint8ClampedArray([...color, 255])
  applyLUT(pixel, parseCubeLUT(cube))
  return [...pixel.slice(0, 3)]
}

/** 3D table whose entry for r, g, b is `color(r, g, b)`; red changes fastest */
function cube3d(size: number, color: (r: number, g: number, b: number) => number[], header = ''): string {
  const lines = [`LUT_3D_SIZE ${size}`, header]
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    lines.push(color(r / (size - 1), g / (size - 1), b / (size - 1)).join(' '))
  }
  return lines.join('\n')
}

describe('applyLUT', () => {
  it('keeps colours with a neutral table and swaps channels with a swapped one', () => {
    expect(apply(cube3d(5, (r, g, b) => [r, g, b]), [200, 100, 50])).toEqual([200, 100, 50])
    expect(apply(cube3d(5, (r, g, b) => [b, r, g]), [200, 100, 50])).toEqual([50, 200, 100])
  })

  it('reads tables for one channel at a time', () => {
    expect(apply('LUT_1D_SIZE 2\n1 0 0\n0 1 0.5', [255, 100, 200])).toEqual([0, 100, 100])
  })

  it('respects the input range', () => {
    expect(apply(cube3d(3, (r, g, b) => [r * 2, g * 2, b * 2], 'DOMAIN_MAX 2 2 2'), [200, 100, 50])).toEqual([200, 100, 50])
  })
})
