import { describe, expect, it } from 'vitest'
import {
  computeLayout, computeOutputSize, cropToScreen, enlargementToFit, frameInSource, invert, mapBox, multiply, sourceToLayout, transformPoint,
  VIEWPORT_MARGIN, type GeometryEdits, type RenderLimits, type Size,
} from './layout'

const PHOTO: Size = { w: 3000, h: 2000 }
const VIEWPORT: Size = { w: 608, h: 608 }
const BIG_LIMITS: RenderLimits = { maxDimension: 16384, maxPixels: 100_000_000 }

const edits = (changes: Partial<GeometryEdits> = {}): GeometryEdits => ({
  cropRatio: 'original',
  customCrop: null,
  rotation: 0,
  flipH: false,
  flipV: false,
  perspective: { horizontal: 0, vertical: 0, rotation: 0 },
  ...changes,
})

describe('computeLayout', () => {
  it('fits the whole photo inside the viewport margin', () => {
    const layout = computeLayout(PHOTO, edits(), VIEWPORT)
    expect(layout.crop).toEqual({ x: 0, y: 0, w: 3000, h: 2000 })
    expect(layout.width).toBeCloseTo(VIEWPORT.w - VIEWPORT_MARGIN)
    expect(layout.height).toBeCloseTo(400)
    expect(layout.scale).toBeCloseTo(0.2)
  })

  it('never enlarges a small photo', () => {
    const layout = computeLayout({ w: 100, h: 50 }, edits(), VIEWPORT)
    expect(layout).toMatchObject({ width: 100, height: 50, scale: 1 })
  })

  it.each([
    ['1:1', 1], ['4:5', 4 / 5], ['16:9', 16 / 9], ['9:16', 9 / 16], ['3:4', 3 / 4], ['2:3', 2 / 3],
  ])('centres a %s crop inside the photo', (cropRatio, ratio) => {
    const { crop, width, height } = computeLayout(PHOTO, edits({ cropRatio }), VIEWPORT)
    expect(crop.w / crop.h).toBeCloseTo(ratio)
    expect(width / height).toBeCloseTo(ratio)
    expect(crop.x + crop.w / 2).toBeCloseTo(PHOTO.w / 2)
    expect(crop.y + crop.h / 2).toBeCloseTo(PHOTO.h / 2)
    expect(crop.w === PHOTO.w || crop.h === PHOTO.h).toBe(true)
  })

  it('prefers a custom crop over the ratio', () => {
    const customCrop = { x: 0.1, y: 0.2, w: 0.5, h: 0.25 }
    const { crop } = computeLayout(PHOTO, edits({ cropRatio: '1:1', customCrop }), VIEWPORT)
    expect(crop).toEqual({ x: 300, y: 400, w: 1500, h: 500 })
  })

  it('ignores an empty custom crop', () => {
    const { crop } = computeLayout(PHOTO, edits({ customCrop: { x: 0.5, y: 0.5, w: 0, h: 0 } }), VIEWPORT)
    expect(crop).toEqual({ x: 0, y: 0, w: 3000, h: 2000 })
  })

  it.each([90, -90, 270])('swaps width and height at %i degrees', (rotation) => {
    const layout = computeLayout(PHOTO, edits({ rotation }), VIEWPORT)
    expect(layout.width).toBeCloseTo(400)
    expect(layout.height).toBeCloseTo(600)
  })

  it('leaves room for perspective skew', () => {
    const plain = computeLayout(PHOTO, edits(), VIEWPORT)
    const skewed = computeLayout(PHOTO, edits({ perspective: { horizontal: 5, vertical: 0, rotation: 0 } }), VIEWPORT)
    expect(skewed.scale).toBeCloseTo(plain.scale * 0.88)
  })
})

describe('matrices', () => {
  it('multiply applies the right-hand matrix first', () => {
    const scaleThenMove = multiply([1, 0, 0, 1, 10, 0], [2, 0, 0, 2, 0, 0])
    expect(transformPoint(scaleThenMove, { x: 3, y: 4 })).toEqual({ x: 16, y: 8 })
  })

  it('falls back to the identity for a matrix that cannot be inverted', () => {
    expect(invert([0, 0, 0, 0, 5, 5])).toEqual([1, 0, 0, 1, 0, 0])
  })

  it('maps the crop corners to the layout corners', () => {
    const e = edits({ cropRatio: '1:1' })
    const layout = computeLayout(PHOTO, e, VIEWPORT)
    const m = sourceToLayout(layout, e)
    const { crop } = layout
    const topLeft = transformPoint(m, { x: crop.x, y: crop.y })
    const bottomRight = transformPoint(m, { x: crop.x + crop.w, y: crop.y + crop.h })
    expect(topLeft.x).toBeCloseTo(0)
    expect(topLeft.y).toBeCloseTo(0)
    expect(bottomRight.x).toBeCloseTo(layout.width)
    expect(bottomRight.y).toBeCloseTo(layout.height)
  })

  it('turns the top-left corner clockwise to the top right at 90 degrees', () => {
    const e = edits({ rotation: 90 })
    const layout = computeLayout(PHOTO, e, VIEWPORT)
    const p = transformPoint(sourceToLayout(layout, e), { x: 0, y: 0 })
    expect(p.x).toBeCloseTo(layout.width)
    expect(p.y).toBeCloseTo(0)
  })

  it('flips the photo before rotating it', () => {
    const e = edits({ rotation: 90, flipH: true })
    const layout = computeLayout(PHOTO, e, VIEWPORT)
    const p = transformPoint(sourceToLayout(layout, e), { x: 0, y: 0 })
    expect(p.x).toBeCloseTo(layout.width)
    expect(p.y).toBeCloseTo(layout.height)
  })

  it.each<[string, Partial<GeometryEdits>]>([
    ['flips', { flipH: true, flipV: true }],
    ['rotation and one flip', { rotation: 37, flipH: true }],
    ['perspective', { perspective: { horizontal: 12, vertical: -8, rotation: 5 } }],
    ['everything', {
      rotation: -90, flipV: true, customCrop: { x: 0.2, y: 0.1, w: 0.4, h: 0.6 },
      perspective: { horizontal: -10, vertical: 15, rotation: -3 },
    }],
  ])('returns to the same source point after a round trip with %s', (_name, changes) => {
    const e = edits(changes)
    const toLayout = sourceToLayout(computeLayout(PHOTO, e, VIEWPORT), e)
    const point = { x: 1234, y: 567 }
    const back = transformPoint(invert(toLayout), transformPoint(toLayout, point))
    expect(back.x).toBeCloseTo(point.x, 6)
    expect(back.y).toBeCloseTo(point.y, 6)
  })
})

describe('computeOutputSize', () => {
  const layout = computeLayout(PHOTO, edits(), VIEWPORT)

  it("uses the photo's own pixels", () => {
    const out = computeOutputSize(layout, null, BIG_LIMITS)
    expect(out).toMatchObject({ width: 3000, height: 2000, limited: false })
    expect(out.pixelRatio).toBeCloseTo(1 / layout.scale)
  })

  it('keeps native pixels for crops, 90 degree turns and perspective', () => {
    const size = (e: GeometryEdits): number[] => {
      const { width, height } = computeOutputSize(computeLayout(PHOTO, e, VIEWPORT), null, BIG_LIMITS)
      return [width, height]
    }
    expect(size(edits({ cropRatio: '1:1' }))).toEqual([2000, 2000])
    expect(size(edits({ rotation: 90 }))).toEqual([2000, 3000])
    expect(size(edits({ perspective: { horizontal: 5, vertical: 0, rotation: 0 } }))).toEqual([3000, 2000])
  })

  it('does not depend on the viewport', () => {
    const phone = computeLayout(PHOTO, edits(), { w: 360, h: 400 })
    expect(computeOutputSize(phone, null, BIG_LIMITS)).toMatchObject({ width: 3000, height: 2000 })
  })

  it('treats a zero resize as no resize', () => {
    expect(computeOutputSize(layout, { width: 0, height: 0, lockAspect: true }, BIG_LIMITS)).toMatchObject({ width: 3000, height: 2000 })
  })

  it('uses the Resize dimensions and renders big enough for both axes', () => {
    const out = computeOutputSize(layout, { width: 1000, height: 1000, lockAspect: false }, BIG_LIMITS)
    expect(out).toMatchObject({ width: 1000, height: 1000, limited: false })
    expect(layout.width * out.pixelRatio).toBeGreaterThanOrEqual(1000 - 1e-6)
    expect(layout.height * out.pixelRatio).toBeGreaterThanOrEqual(1000 - 1e-6)
  })

  it('respects the longest side the device allows', () => {
    const out = computeOutputSize(layout, null, { ...BIG_LIMITS, maxDimension: 1500 })
    expect(out).toMatchObject({ width: 1500, height: 1000, limited: true })
  })

  it('limits an oversized Resize and keeps its shape', () => {
    const out = computeOutputSize(layout, { width: 40000, height: 10000, lockAspect: false }, { ...BIG_LIMITS, maxDimension: 4000 })
    expect(out).toMatchObject({ width: 4000, height: 1000, limited: true })
    expect(layout.width * out.pixelRatio).toBeLessThanOrEqual(4000 + 1e-6)
  })

  it('never exceeds the pixel budget, even after rounding', () => {
    const maxPixels = 16_777_216
    for (let w = 4200; w < 8000; w += 37) {
      const source = { w, h: 5003 }
      const wide = computeLayout(source, edits(), VIEWPORT)
      const out = computeOutputSize(wide, null, { maxDimension: 16384, maxPixels })
      expect(out.limited).toBe(true)
      expect(out.width * out.height).toBeLessThanOrEqual(maxPixels)
      expect(Math.round(wide.width * out.pixelRatio) * Math.round(wide.height * out.pixelRatio)).toBeLessThanOrEqual(maxPixels)
    }
  })
})

describe('cropping a turned photo', () => {
  const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }
  const source = { w: 3000, h: 2000 }

  it('gives the ratio that was asked for', () => {
    for (const rotation of [0, 90, 180, 270]) {
      const { width, height } = computeLayout(source, edits({ rotation, cropRatio: '16:9' }), { w: 1e6, h: 1e6 })
      expect(width / height).toBeCloseTo(16 / 9)
    }
  })

  it('maps the crop to the screen and back', () => {
    const quarter = mapBox(cropToScreen(edits({ rotation: 90 })), box)
    expect(quarter.x).toBeCloseTo(1 - 0.2 - 0.4)
    expect(quarter.y).toBeCloseTo(0.1)
    expect(quarter.w).toBeCloseTo(0.4)
    for (const rotation of [0, 90, 180, 270]) {
      for (const flipH of [true, false]) {
        const m = cropToScreen(edits({ rotation, flipH, flipV: true, cropRatio: '1:1' }))
        const back = mapBox(invert(m), mapBox(m, box))
        for (const key of ['x', 'y', 'w', 'h'] as const) expect(back[key]).toBeCloseTo(box[key])
      }
    }
  })
})

describe('filling the frame', () => {
  const tilts: [string, Partial<GeometryEdits>][] = [
    ['a small tilt', { perspective: { horizontal: 0, vertical: 0, rotation: 5, fill: true } }],
    ['a quarter turn', { perspective: { horizontal: 0, vertical: 0, rotation: 90, fill: true } }],
    ['skew', { perspective: { horizontal: 20, vertical: -12, rotation: -7, fill: true } }],
    ['a turned, flipped crop', {
      rotation: 90, flipH: true, customCrop: { x: 0.2, y: 0.1, w: 0.4, h: 0.6 },
      perspective: { horizontal: 0, vertical: 8, rotation: 30, fill: true },
    }],
  ]

  it.each(tilts)('shows nothing outside the crop, and touches its edge, with %s', (_name, changes) => {
    const e = edits(changes)
    const layout = computeLayout(PHOTO, e, VIEWPORT)
    const { crop } = layout
    const over = frameInSource(layout, e, PHOTO).map((p) => Math.max(
      Math.abs(p.x * PHOTO.w - crop.x - crop.w / 2) / (crop.w / 2),
      Math.abs(p.y * PHOTO.h - crop.y - crop.h / 2) / (crop.h / 2),
    ))
    expect(Math.max(...over)).toBeCloseTo(1, 6)
  })

  it.each(tilts)('keeps the shape of the frame with %s', (_name, changes) => {
    const filled = computeLayout(PHOTO, edits(changes), VIEWPORT)
    const open = computeLayout(PHOTO, edits({ ...changes, perspective: { ...changes.perspective!, fill: false } }), VIEWPORT)
    expect(filled.width / filled.height).toBeCloseTo(open.width / open.height)
  })

  it('exports the same part of the photo from every screen size', () => {
    const e = edits(tilts[0][1])
    const size = (viewport: Size) => computeOutputSize(computeLayout(PHOTO, e, viewport), null, BIG_LIMITS)
    expect(size(VIEWPORT)).toMatchObject({ width: size({ w: 300, h: 900 }).width, height: size({ w: 300, h: 900 }).height })
    expect(size(VIEWPORT).width).toBeLessThan(3000)
  })

  it('changes nothing without a tilt, or in projects saved before it existed', () => {
    const plain = computeLayout(PHOTO, edits(), VIEWPORT)
    expect(computeLayout(PHOTO, edits({ perspective: { horizontal: 0, vertical: 0, rotation: 0, fill: true } }), VIEWPORT)).toEqual(plain)
    const old = computeLayout(PHOTO, edits({ perspective: { horizontal: 0, vertical: 0, rotation: 5 } }), VIEWPORT)
    expect(old.scale).toBeCloseTo(plain.scale * 0.88)
  })
})

describe('enlargementToFit', () => {
  const enlargement = (source: Size) => enlargementToFit(computeLayout(source, edits(), VIEWPORT), VIEWPORT)

  it('fills the space with small photos, up to a limit', () => {
    expect(enlargement({ w: 300, h: 200 })).toBeCloseTo(2)
    expect(enlargement({ w: 20, h: 20 })).toBe(8)
  })

  it('leaves photos that fill the space alone', () => {
    expect(enlargement(PHOTO)).toBe(1)
    expect(enlargement({ w: 600, h: 400 })).toBeCloseTo(1)
  })
})
