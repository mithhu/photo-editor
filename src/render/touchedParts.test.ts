import { describe, expect, it } from 'vitest'
import type { HealOp, RemoveOp, SelectionEdit } from '../types'
import { touchedParts, type Box } from './touchedParts'

const size = { w: 1280, h: 640 }
const covers = (parts: Box[], x: number, y: number): boolean =>
  parts.some((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h)
const share = (parts: Box[]): number => parts.reduce((sum, p) => sum + p.w * p.h, 0)

const heal = (points: HealOp['points']): HealOp => ({ type: 'heal', points, dx: 0.1, dy: 0, radius: 0.01 })

describe('touchedParts', () => {
  it('is empty without retouching', () => {
    expect(touchedParts([], size)).toEqual([])
  })

  it('covers the painted dabs and little else', () => {
    const parts = touchedParts([heal([{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.25 }])], size)
    for (const [x, y] of [[0.2, 0.5], [0.2095, 0.5], [0.2, 0.5195], [0.8, 0.25]]) expect(covers(parts, x, y)).toBe(true)
    expect(covers(parts, 0.5, 0.5)).toBe(false)
    expect(share(parts)).toBeLessThan(0.01)
  })

  it('handles strokes over and past the edge', () => {
    const parts = touchedParts([heal([{ x: 1, y: 1 }, { x: 1.5, y: 0.5 }])], size)
    expect(covers(parts, 0.999, 0.999)).toBe(true)
    expect(covers(parts, 0.999, 0.5)).toBe(false)
  })

  it('looks again at a stroke that is still being painted', () => {
    const op = heal([{ x: 0.2, y: 0.5 }])
    touchedParts([op], size, true)
    op.points.push({ x: 0.6, y: 0.5 })
    expect(covers(touchedParts([op], size, true), 0.6, 0.5)).toBe(true)
  })

  it('covers the selected pixels of a mask', () => {
    const mask = new Uint8Array(100 * 50)
    mask[25 * 100 + 40] = 1
    mask[49 * 100 + 99] = 255
    const op: SelectionEdit = { type: 'selection', op: 'erase', mask: mask.buffer, width: 100, height: 50 }
    const parts = touchedParts([op], size)
    expect(covers(parts, 0.405, 0.51)).toBe(true)
    expect(covers(parts, 0.995, 0.99)).toBe(true)
    expect(covers(parts, 0.7, 0.7)).toBe(false)
  })

  it('covers the replaced pixels of a removal, across rows', () => {
    // 10 wide: skip 8, then 5 pixels that wrap onto the next row
    const op: RemoveOp = {
      type: 'remove', x: 0.5, y: 0.5, w: 0.1, h: 0.2, width: 10, height: 10,
      runs: Uint32Array.from([8, 5]).buffer, pixels: new ArrayBuffer(20),
    }
    const parts = touchedParts([op], size)
    expect(covers(parts, 0.595, 0.51)).toBe(true)
    expect(covers(parts, 0.505, 0.53)).toBe(true)
    expect(covers(parts, 0.5, 0.65)).toBe(false)
  })
})
