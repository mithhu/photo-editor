import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState, FaceStickerInstance } from '../types'
import { computeLayout, sourceToLayout, type Matrix } from './layout'
import { layoutSticker, type StickerLayout } from './stages'

const SOURCE = { w: 800, h: 400 }
const sticker: FaceStickerInstance = {
  id: '1', stickerId: 'hat', emoji: '🎩', anchor: 'forehead', offsetY: 0, scale: 1, rotation: 10, photoPosition: { x: 0.25, y: 0.5 },
}

function place(changes: Partial<EditState>, item = sticker): StickerLayout {
  const edits = { ...INITIAL_EDIT_STATE, ...changes }
  const layout = computeLayout(SOURCE, edits, { w: 808, h: 808 })
  const matrix: Matrix = sourceToLayout(layout, edits)
  return layoutSticker(item, null, SOURCE, layout, matrix)
}
const turnOf = (s: StickerLayout): number => ((Math.round(s.rotation) % 360) + 360) % 360

describe('layoutSticker', () => {
  it('stays on its spot of the photo and turns with it', () => {
    const plain = place({})
    expect([plain.x, plain.y, turnOf(plain), plain.mirrored]).toEqual([200, 200, 10, false])
    const turned = place({ rotation: 90 })
    expect(turned.x).toBeCloseTo(200)
    expect(turned.y).toBeCloseTo(200)
    expect(turnOf(turned)).toBe(100)
  })

  it('is mirrored by one flip, not by two', () => {
    const flipped = place({ flipH: true })
    expect(flipped.x).toBeCloseTo(600)
    expect([turnOf(flipped), flipped.mirrored]).toEqual([350, true])
    expect([turnOf(place({ flipV: true })), place({ flipV: true }).mirrored]).toEqual([170, true])
    expect([turnOf(place({ flipH: true, flipV: true })), place({ flipH: true, flipV: true }).mirrored]).toEqual([190, false])
  })

  it('keeps the position of stickers dragged in an older version', () => {
    const old = place({}, { ...sticker, photoPosition: undefined, manualX: 0.75, manualY: 0.25 })
    expect([old.x, old.y]).toEqual([600, 100])
  })
})
