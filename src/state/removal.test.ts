import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState, RemoveOp } from '../types'
import { applyEdit, createHistory, redoStep, undoStep } from './history'
import { addRemoval, isRemovalStale, type RemovalContext } from './removal'

const op: RemoveOp = { type: 'remove', x: 0.1, y: 0.1, w: 0.1, h: 0.1, width: 1, height: 1, runs: new Uint32Array([0, 1]).buffer, pixels: new Uint8Array(4).buffer }

describe('addRemoval', () => {
  it('is one undo step that keeps other edits made meanwhile', () => {
    const start = createHistory({ ...INITIAL_EDIT_STATE, drawingMode: 'remove' }, 'photo')
    const edited = applyEdit(start, { brightness: 1.2 })
    const removed = applyEdit(edited, (s) => addRemoval(s, op, start.present.editState.retouch, false))
    expect(removed.present.editState).toMatchObject({ brightness: 1.2, retouch: [op] })
    expect(undoStep(removed).present.editState).toMatchObject({ brightness: 1.2, retouch: [] })
    expect(redoStep(undoStep(removed)).present.editState.retouch[0]).toBe(op)
  })

  it('changes nothing when the retouching was changed meanwhile', () => {
    const state: EditState = { ...INITIAL_EDIT_STATE, retouch: [op] }
    expect(addRemoval(state, op, INITIAL_EDIT_STATE.retouch, false)).toBe(state)
  })

  it('clears a removed selection only', () => {
    const state: EditState = { ...INITIAL_EDIT_STATE, selectionMask: new ArrayBuffer(1), selectionSize: { w: 1, h: 1 } }
    expect(addRemoval(state, op, state.retouch, true).selectionMask).toBeNull()
    expect(addRemoval(state, op, state.retouch, false).selectionMask).toBe(state.selectionMask)
  })
})

describe('isRemovalStale', () => {
  const before: RemovalContext = { imageSrc: 'a', retouch: [], drawingMode: 'remove', historyIndex: 3 }

  it('is fine while other edits are added', () => {
    expect(isRemovalStale(before, { ...before, historyIndex: 4 })).toBe(false)
  })

  it('is stale after an undo, another photo, other retouching or leaving the tool', () => {
    expect(isRemovalStale(before, { ...before, historyIndex: 2 })).toBe(true)
    expect(isRemovalStale(before, { ...before, imageSrc: 'b' })).toBe(true)
    expect(isRemovalStale(before, { ...before, retouch: [op] })).toBe(true)
    expect(isRemovalStale(before, { ...before, drawingMode: null })).toBe(true)
  })
})
