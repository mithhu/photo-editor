import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState } from '../types'
import { changeToolSize, suggestRetouchSize, toolSize } from './toolSize'

const edits = (changes: Partial<EditState>): EditState => ({ ...INITIAL_EDIT_STATE, ...changes })

describe('tool sizes', () => {
  it('changes the size of the tool in use and leaves the other alone', () => {
    const removing = changeToolSize(edits({ drawingMode: 'remove', brushSize: 7, retouchSize: 40 }), 5)
    expect([removing.brushSize, removing.retouchSize]).toEqual([7, 45])
    const drawing = changeToolSize({ ...removing, drawingMode: 'brush' }, -20)
    expect([drawing.brushSize, drawing.retouchSize]).toEqual([1, 45])
  })

  it('works before a size was suggested', () => {
    expect(toolSize(edits({ drawingMode: 'heal' }))).toBeGreaterThan(20)
    expect(toolSize(edits({ drawingMode: null }))).toBe(5)
  })

  it('suggests a size that fits the photo on screen', () => {
    expect(suggestRetouchSize({ width: 990, height: 660 })).toBe(33)
    expect(suggestRetouchSize({ width: 350, height: 260 })).toBe(13)
    expect(suggestRetouchSize({ width: 900, height: 40 })).toBe(12)
  })
})
