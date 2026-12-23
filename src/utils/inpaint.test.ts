import { describe, expect, it } from 'vitest'
import { dilate, FEATHER, inpaint, InpaintError } from './inpaint'

type Paint = (x: number, y: number) => number[]

const picture = (w: number, h: number, paint: Paint): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4)
  return data
}

const box = (w: number, h: number, x0: number, y0: number, x1: number, y1: number): Uint8Array => {
  const mask = new Uint8Array(w * h)
  for (let y = y0; y < y1; y++) mask.fill(1, y * w + x0, y * w + x1)
  return mask
}

/** Fills the hole after painting it magenta, and returns the largest error against the clean picture. */
function worstError(w: number, h: number, paint: Paint, mask: Uint8Array): number {
  const clean = picture(w, h, paint)
  const data = clean.slice()
  mask.forEach((m, i) => { if (m) data.set([255, 0, 255, 255], i * 4) })
  const result = inpaint({ data, mask, width: w, height: h })
  let worst = 0
  result.data.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - clean[i])) })
  return worst
}

const noise: Paint = (x, y) => [(x * 37 + y * 91) % 256, (x * x + y * 13) % 256, (x * y) % 256, 255]

describe('inpaint', () => {
  it('fills a plain area with exactly its colour', () => {
    expect(worstError(80, 60, () => [40, 120, 200, 255], box(80, 60, 30, 20, 50, 40))).toBe(0)
  })

  it('continues a gradient', () => {
    // The colours across the hole differ by 60
    expect(worstError(120, 90, (x, y) => [x * 2, y * 2, 100, 255], box(120, 90, 45, 30, 75, 60))).toBeLessThanOrEqual(15)
  })

  it('continues stripes in step', () => {
    // One pixel out of step would be an error of 190
    const stripes: Paint = (x) => (x % 8 < 4 ? [30, 30, 30, 255] : [220, 220, 220, 255])
    expect(worstError(120, 90, stripes, box(120, 90, 45, 30, 73, 58))).toBeLessThanOrEqual(30)
  })

  it('fills holes at the edge and corner of the photo', () => {
    const wall: Paint = (_x, y) => (y < 30 ? [200, 180, 160, 255] : [60, 90, 40, 255])
    expect(worstError(80, 60, wall, box(80, 60, 0, 40, 20, 60))).toBeLessThanOrEqual(2)
    expect(worstError(80, 60, wall, box(80, 60, 60, 20, 80, 40))).toBeLessThanOrEqual(12)
  })

  it('leaves pixels away from the hole alone and reports what it changed', () => {
    const data = picture(80, 60, noise)
    const before = data.slice()
    const mask = box(80, 60, 30, 20, 45, 35)
    const result = inpaint({ data, mask, width: 80, height: 60 })
    expect(data).toEqual(before)
    const near = dilate(mask, 80, 60, FEATHER)
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) expect(result.changed[i]).toBe(1)
      if (near[i]) continue
      expect(result.changed[i]).toBe(0)
      expect(result.data.slice(i * 4, i * 4 + 4)).toEqual(before.slice(i * 4, i * 4 + 4))
    }
  })

  it('gives the same result every time', () => {
    const input = { data: picture(80, 60, noise), mask: box(80, 60, 30, 20, 45, 35), width: 80, height: 60 }
    expect(inpaint(input).data).toEqual(inpaint(input).data)
  })

  it('leaves nothing behind when the surroundings are transparent', () => {
    const data = picture(80, 60, (x, y) => (x > 30 && x < 45 && y > 20 && y < 35 ? [255, 0, 0, 255] : [0, 0, 0, 0]))
    const result = inpaint({ data, mask: box(80, 60, 28, 18, 48, 38), width: 80, height: 60 })
    for (let i = 3; i < result.data.length; i += 4) expect(result.data[i]).toBe(0)
  })

  it('reports progress up to the end', () => {
    const seen: number[] = []
    inpaint({ data: picture(80, 60, noise), mask: box(80, 60, 30, 20, 45, 35), width: 80, height: 60, onProgress: (f) => seen.push(f) })
    expect(seen).toEqual([...seen].sort((a, b) => a - b))
    expect(seen[seen.length - 1]).toBe(1)
  })

  it('says so when there is nothing to fill or too little to copy from', () => {
    const problem = (mask: Uint8Array): string => {
      try {
        inpaint({ data: picture(40, 40, noise), mask, width: 40, height: 40 })
      } catch (error) {
        if (error instanceof InpaintError) return error.problem
      }
      return 'none'
    }
    expect(problem(new Uint8Array(1600))).toBe('empty')
    expect(problem(new Uint8Array(1600).fill(1))).toBe('little-source')
    expect(problem(box(40, 40, 2, 2, 38, 38))).toBe('little-source')
  })

  it('copes with a photo barely bigger than a patch', () => {
    expect(worstError(16, 16, () => [9, 9, 9, 255], box(16, 16, 0, 0, 3, 3))).toBe(0)
  })
})
