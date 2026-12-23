import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../../constants'
import { applyEdit, createHistory, undoStep } from '../../state/history'
import type { EditState } from '../../types'
import { ADJUSTMENT_DEFAULTS, COMPACT_ADJUSTMENT_DEFAULTS } from './resetAdjustments'

const edited: EditState = {
  ...INITIAL_EDIT_STATE,
  brightness: 1.4,
  warmth: 0.5,
  vignette: 0.3,
  grain: { amount: 20, size: 2 },
  lightLeak: { type: 'warm', intensity: 0.8 },
  sharpen: 40,
  gradientMap: { ...INITIAL_EDIT_STATE.gradientMap, enabled: true },
  preset: 'vivid',
  rotation: 90,
  customCrop: { x: 0, y: 0, w: 0.5, h: 0.5 },
  cropRatio: 'custom',
  brushStrokes: [{ tool: 'brush', color: '#fff', size: 5, opacity: 1, points: [{ x: 0, y: 0 }] }],
}

describe('resetting adjustments', () => {
  it('only touches what the desktop card shows, as one undo step', () => {
    const h = applyEdit(createHistory(edited, 'photo'), ADJUSTMENT_DEFAULTS)
    const { brightness, warmth, vignette, grain, lightLeak } = INITIAL_EDIT_STATE
    expect(h.present.editState).toEqual({ ...edited, brightness, warmth, vignette, grain, lightLeak })
    expect(h.past).toHaveLength(1)
    expect(undoStep(h).present.editState).toEqual(edited)
  })

  it('also covers the extra controls of the mobile tab', () => {
    const { editState } = applyEdit(createHistory(edited, 'photo'), COMPACT_ADJUSTMENT_DEFAULTS).present
    expect(editState).toMatchObject({ sharpen: 0, gradientMap: { enabled: false }, preset: 'vivid', rotation: 90 })
    expect(editState.brushStrokes).toBe(edited.brushStrokes)
  })
})
