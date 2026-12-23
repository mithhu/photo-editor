import { describe, expect, it } from 'vitest'
import type { BrushStroke } from '../types'
import { splitAtLastEraser } from './strokes'

const strokes = (tools: string): BrushStroke[] =>
  [...tools].map((t) => ({ tool: t === 'e' ? 'eraser' : 'brush', color: t, size: 5, opacity: 1, points: [] }))
const names = (list: BrushStroke[]): string => list.map((s) => s.color).join('')

describe('splitAtLastEraser', () => {
  it.each([
    ['', '', ''],
    ['ee', '', ''],
    ['ab', '', 'ab'],
    ['eab', '', 'ab'],
    ['abec', 'abe', 'c'],
    ['eaebe', 'aebe', ''],
  ])('%s', (all, erased, rest) => {
    const split = splitAtLastEraser(strokes(all))
    expect([names(split.erased), names(split.rest)]).toEqual([erased, rest])
  })
})
