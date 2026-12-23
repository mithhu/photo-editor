import { describe, expect, it } from 'vitest'
import type { HealOp } from '../types'
import { retouchSince } from './bakedRetouch'

const op = (radius: number): HealOp => ({ type: 'heal', points: [], dx: 0, dy: 0, radius })
const [a, b, c] = [op(1), op(2), op(3)]

describe('retouchSince', () => {
  it('leaves only what was added later', () => {
    expect(retouchSince([a, b, c], [a, b])).toEqual([c])
    expect(retouchSince([a], [a])).toEqual([])
    expect(retouchSince([a], [])).toEqual([a])
  })

  it('says so when a baked change was undone', () => {
    expect(retouchSince([a], [a, b])).toBeNull()
    // Same values, but not the same edit
    expect(retouchSince([op(1)], [a])).toBeNull()
  })
})
