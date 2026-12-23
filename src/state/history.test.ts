import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import type { RetouchOp } from '../types'
import { applyEdit, createHistory, endGroup, redoStep, replacePhoto, resetAll, undoStep, type EditHistory } from './history'

const start = (): EditHistory => createHistory(INITIAL_EDIT_STATE, 'photo-a')
const replaced = (h: EditHistory, src: string, baked?: RetouchOp[]): EditHistory => {
  const next = replacePhoto(h, src, baked)
  if (!next) throw new Error('The new photo was not used')
  return next
}
const mask = new Uint8Array([1, 0, 1, 0]).buffer
const selection = { selectionMask: mask, selectionSize: { w: 2, h: 2 } }

describe('view and tool settings', () => {
  it('never create an undo step or clear redo', () => {
    const undone = undoStep(applyEdit(start(), { brightness: 1.2 }))
    const h = applyEdit(undone, { zoom: 2, panX: 5, drawingMode: 'brush', brushColor: '#000000', ...selection })
    expect(h.past).toHaveLength(0)
    expect(h.future).toHaveLength(1)
    expect(h.present.editState).toMatchObject({ zoom: 2, drawingMode: 'brush', selectionMask: mask })
  })

  it('are left alone by undo and redo', () => {
    let h = applyEdit(start(), { brightness: 1.2 })
    h = applyEdit(h, { zoom: 3, drawingMode: 'wand', ...selection })
    h = undoStep(h)
    expect(h.present.editState).toMatchObject({ brightness: 1, zoom: 3, drawingMode: 'wand', selectionMask: mask })
    h = redoStep(applyEdit(h, { zoom: 1.5 }))
    expect(h.present.editState).toMatchObject({ brightness: 1.2, zoom: 1.5, drawingMode: 'wand' })
  })
})

describe('undo steps', () => {
  it('ignores changes that alter nothing', () => {
    const h = applyEdit(start(), { brightness: 1.2 })
    expect(applyEdit(h, { brightness: 1.2 })).toBe(h)
    const same = applyEdit(h, (s) => ({ ...s, tiltShift: { ...s.tiltShift }, textOverlays: [] }))
    expect(same.past).toHaveLength(1)
  })

  it('groups consecutive changes with the same key', () => {
    let h = start()
    for (let i = 1; i <= 50; i++) h = applyEdit(h, { rotation: i }, { coalesce: 'drag-1' })
    expect(h.past).toHaveLength(1)
    h = applyEdit(h, { rotation: 60 }, { coalesce: 'drag-2' })
    expect(h.past).toHaveLength(2)
    expect(undoStep(h).present.editState.rotation).toBe(50)
    expect(undoStep(undoStep(h)).present.editState.rotation).toBe(0)
  })

  it('ends a group on another edit, undo, redo and endGroup', () => {
    const key = { coalesce: 'k' }
    const grouped = applyEdit(start(), { rotation: 1 }, key)
    expect(applyEdit(applyEdit(grouped, { contrast: 2 }), { rotation: 2 }, key).past).toHaveLength(3)
    expect(applyEdit(redoStep(undoStep(grouped)), { rotation: 2 }, key).past).toHaveLength(2)
    expect(applyEdit(endGroup(grouped), { rotation: 2 }, key).past).toHaveLength(2)
    const afterUndo = applyEdit(undoStep(grouped), { rotation: 2 }, key)
    expect(afterUndo.past).toHaveLength(1)
    expect(afterUndo.future).toHaveLength(0)
  })

  it('keeps the last 30 steps, also through redo', () => {
    let h = start()
    for (let i = 1; i <= 40; i++) h = applyEdit(h, { rotation: i })
    expect(h.past).toHaveLength(30)
    for (let i = 0; i < 35; i++) h = undoStep(h)
    expect(h.present.editState.rotation).toBe(10)
    for (let i = 0; i < 35; i++) h = redoStep(h)
    expect(h.past).toHaveLength(30)
    expect(h.present.editState.rotation).toBe(40)
  })
})

describe('selection', () => {
  it('is cleared when the photo is reframed, directly or by undo/redo', () => {
    const cropped = applyEdit(applyEdit(start(), selection), { customCrop: { x: 0, y: 0, w: 0.5, h: 0.5 } })
    expect(cropped.present.editState).toMatchObject({ selectionMask: null, selectionSize: null })
    const undone = undoStep(applyEdit(cropped, selection))
    expect(undone.present.editState.selectionMask).toBeNull()
    expect(redoStep(applyEdit(undone, selection)).present.editState.selectionMask).toBeNull()
  })

  it('survives edits that keep the framing', () => {
    const h = applyEdit(applyEdit(start(), selection), { contrast: 1.5 })
    expect(h.present.editState.selectionMask).toBe(mask)
  })
})

describe('replacing the photo', () => {
  it('is one undoable step that keeps the edits', () => {
    let h = replaced(applyEdit(start(), { brightness: 1.2 }), 'photo-b')
    expect(h.present).toMatchObject({ imageSrc: 'photo-b', editState: { brightness: 1.2 } })
    expect(h.originalImageSrc).toBe('photo-a')
    h = undoStep(h)
    expect(h.present).toMatchObject({ imageSrc: 'photo-a', editState: { brightness: 1.2 } })
    expect(redoStep(h).present.imageSrc).toBe('photo-b')
  })

  it('takes over the retouching that is part of the new photo, in the same step', () => {
    const heal = (radius: number): RetouchOp => ({ type: 'heal', points: [], dx: 0, dy: 0, radius })
    const [baked, later] = [heal(0.1), heal(0.2)]
    const during = applyEdit(applyEdit(start(), { retouch: [baked] }), { retouch: [baked, later] })
    const h = replaced(during, 'photo-b', [baked])
    expect(h.present).toMatchObject({ imageSrc: 'photo-b', editState: { retouch: [later] } })
    expect(undoStep(h).present).toMatchObject({ imageSrc: 'photo-a', editState: { retouch: [baked, later] } })
    // Undone while the tool ran: the new photo would bring it back
    expect(replacePhoto(undoStep(undoStep(during)), 'photo-b', [baked])).toBeNull()
  })

  it('does nothing when no photo is open', () => {
    const h = createHistory(INITIAL_EDIT_STATE)
    expect(replacePhoto(h, 'late-result')).toBe(h)
  })

  it('drops the oldest steps when the photos get too big to keep', () => {
    let h = start()
    for (let i = 0; i < 6; i++) h = replaced(h, String(i).repeat(60_000_000))
    expect(h.past.map((s) => s.imageSrc?.[0])).toEqual(['2', '3', '4'])
  })
})

describe('resetting everything', () => {
  it('is one step that undo brings back', () => {
    const edited = applyEdit(applyEdit(start(), { brightness: 1.2 }), { rotation: 90, zoom: 2 })
    const h = resetAll(edited, INITIAL_EDIT_STATE)
    expect(h.present).toEqual(start().present)
    expect(h.past).toHaveLength(3)
    expect(undoStep(h).present.editState).toMatchObject({ brightness: 1.2, rotation: 90 })
  })

  it('also returns to the original photo', () => {
    const h = resetAll(replaced(applyEdit(start(), { brightness: 1.2 }), 'photo-b'), INITIAL_EDIT_STATE)
    expect(h.present).toEqual(start().present)
    expect(undoStep(h).present).toMatchObject({ imageSrc: 'photo-b', editState: { brightness: 1.2 } })
  })

  it('adds no step when there is nothing to reset', () => {
    expect(resetAll(applyEdit(start(), { zoom: 2 }), INITIAL_EDIT_STATE).past).toHaveLength(0)
  })
})
