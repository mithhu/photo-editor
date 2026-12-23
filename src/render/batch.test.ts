import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import { measurePhoto } from '../utils/photoStats'
import type { EditState, FaceStickerInstance } from '../types'
import { batchFileName, describeSkippedEdits, editsForBatch, editsForPhoto, fitResize, hasTransparentPixels, limitSide, NO_CHOICES } from './batch'

const sticker: FaceStickerInstance = {
  id: 's', stickerId: 'hat', emoji: 'x', anchor: 'forehead', offsetY: -0.2, scale: 1, rotation: 5,
}
const edits: EditState = {
  ...INITIAL_EDIT_STATE,
  brightness: 1.2,
  preset: 'vintage',
  retouch: [{ type: 'heal', points: [{ x: 0.5, y: 0.5 }], dx: 0.1, dy: 0, radius: 0.02 }],
  brushStrokes: [{ tool: 'brush', color: '#fff', size: 5, opacity: 1, points: [{ x: 0, y: 0 }] }],
  customCrop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 },
  cropRatio: 'custom',
  faceStickers: [{ ...sticker, manualX: 0.3, manualY: 0.4 }],
}

describe('editsForBatch', () => {
  it('drops edits tied to the original photo and keeps the rest', () => {
    const result = editsForBatch(edits)
    expect(result.retouch).toEqual([])
    expect(result.brushStrokes).toEqual([])
    expect(result.customCrop).toBeNull()
    expect(result.cropRatio).toBe('original')
    expect(result.faceStickers).toEqual([sticker])
    expect(result.brightness).toBe(1.2)
    expect(result.preset).toBe('vintage')
  })

  it('keeps crop presets and leaves its input alone', () => {
    const before = structuredClone(edits)
    expect(editsForBatch({ ...edits, cropRatio: '1:1' }).cropRatio).toBe('1:1')
    editsForBatch(edits)
    expect(edits).toEqual(before)
  })
})

describe('describeSkippedEdits', () => {
  it('only speaks up when something is left out', () => {
    expect(describeSkippedEdits({ ...INITIAL_EDIT_STATE, faceStickers: [sticker] })).toBeNull()
    expect(describeSkippedEdits(edits)).toBe(
      'Not copied, as they only fit the original photo: retouching, brush strokes, your hand-placed crop, sticker positions.',
    )
  })
})

describe('fitResize', () => {
  it('keeps the shape of each photo', () => {
    const box = { width: 800, height: 600, lockAspect: false }
    expect(fitResize({ w: 3000, h: 1000 }, box)).toMatchObject({ width: 800, height: 267 })
    expect(fitResize({ w: 1000, h: 2000 }, box)).toMatchObject({ width: 300, height: 600 })
  })

  it('does nothing when Resize is not in use', () => {
    expect(fitResize({ w: 10, h: 10 }, { width: 0, height: 0, lockAspect: true })).toMatchObject({ width: 0, height: 0 })
  })
})

describe('batchFileName', () => {
  it('uses the real format and never repeats a name', () => {
    const taken = new Set<string>()
    expect(batchFileName('a.b.png', 'image/jpeg', taken)).toBe('edited-a.b.jpg')
    expect(batchFileName('A.B.webp', 'image/jpeg', taken)).toBe('edited-A.B (2).jpg')
    expect(batchFileName('a.b.jpg', 'image/jpeg', taken)).toBe('edited-a.b (3).jpg')
    expect(batchFileName('a.b.jpg', 'image/png', taken)).toBe('edited-a.b.png')
    expect(batchFileName('noext', 'image/png', taken)).toBe('edited-noext.png')
  })
})

describe('hasTransparentPixels', () => {
  it('looks at alpha only', () => {
    expect(hasTransparentPixels(new Uint8ClampedArray([0, 0, 0, 255, 1, 2, 3, 254]))).toBe(false)
    expect(hasTransparentPixels(new Uint8ClampedArray([0, 0, 0, 255, 1, 2, 3, 0]))).toBe(true)
  })
})

describe('choices for photos without edits', () => {
  const dark = () => measurePhoto(new Uint8ClampedArray(400).map((_, i) => (i % 4 === 3 ? 255 : 20 + (i % 40))))

  it('enhances each photo from its own light and adds the filter', () => {
    const result = editsForPhoto(INITIAL_EDIT_STATE, { ...NO_CHOICES, enhance: true, preset: 'vivid' }, dark)
    expect(result.preset).toBe('vivid')
    expect(result).not.toMatchObject({ exposure: 1, shadows: 1, brightness: 1 })
    expect(editsForPhoto(INITIAL_EDIT_STATE, NO_CHOICES, dark)).toEqual(INITIAL_EDIT_STATE)
  })

  it('makes large photos smaller and never enlarges one', () => {
    const none = { width: 0, height: 0, lockAspect: true }
    expect(limitSide({ w: 4000, h: 3000 }, none, 2000)).toMatchObject({ width: 2000, height: 1500 })
    expect(limitSide({ w: 800, h: 600 }, none, 2000)).toBe(none)
    expect(limitSide({ w: 4000, h: 3000 }, none, 0)).toBe(none)
    expect(limitSide({ w: 4000, h: 3000 }, { width: 2400, height: 1800, lockAspect: true }, 1200)).toMatchObject({ width: 1200, height: 900 })
  })
})
