/**
 * Pure geometry shared by the preview, export and batch renderers.
 *
 * Three coordinate spaces are used:
 *  - source:  pixels of the original photo
 *  - layout:  CSS pixels of the on-screen preview. Overlay sizes (font size,
 *             brush size, frame width) are stored in these units.
 *  - output:  canvas pixels = layout * pixelRatio. The preview uses the device
 *             pixel ratio; a full-size export uses 1 / layout.scale.
 */
import type { EditState } from '../types'
import { getCropRegion } from '../utils/cropUtils'

export interface Size { w: number; h: number }
export interface Point { x: number; y: number }
/** 2D affine matrix in canvas order: x' = ax + cy + e, y' = bx + dy + f */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number]

export interface Layout {
  crop: { x: number; y: number; w: number; h: number }
  /** Layout (CSS) size of the rendered image */
  width: number
  height: number
  /** Source pixel → layout pixel */
  scale: number
}

export type GeometryEdits = Pick<EditState, 'cropRatio' | 'customCrop' | 'rotation' | 'flipH' | 'flipV' | 'perspective'>

export const VIEWPORT_MARGIN = 8

const rad = (deg: number): number => (deg * Math.PI) / 180

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

export function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2]
  if (!det) return [1, 0, 0, 1, 0, 0]
  return [
    m[3] / det,
    -m[1] / det,
    -m[2] / det,
    m[0] / det,
    (m[2] * m[5] - m[3] * m[4]) / det,
    (m[1] * m[4] - m[0] * m[5]) / det,
  ]
}

export function transformPoint(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }
}

const rotateBy = (deg: number): Matrix => {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg))
  return [c, s, -s, c, 0, 0]
}

/** Turns and skews, around the middle of the crop */
function turnMatrix({ rotation, perspective }: Pick<GeometryEdits, 'rotation' | 'perspective'>): Matrix {
  const p = perspective ?? { horizontal: 0, vertical: 0, rotation: 0 }
  let m = rotateBy(rotation)
  if (p.rotation) m = multiply(m, rotateBy(p.rotation))
  if (p.horizontal) m = multiply(m, [1, 0, Math.tan(rad(p.horizontal)), 1, 0, 0])
  if (p.vertical) m = multiply(m, [1, Math.tan(rad(p.vertical)), 0, 1, 0, 0])
  return m
}

/** How many times smaller a frame of this size must be to show nothing outside the turned crop */
function shrinkToFill(crop: Size, frame: Size, turn: Matrix): number {
  const back = invert(turn)
  const corners = [{ x: frame.w / 2, y: frame.h / 2 }, { x: -frame.w / 2, y: frame.h / 2 }].map((c) => transformPoint(back, c))
  return Math.max(1, ...corners.map((c) => Math.max(Math.abs(c.x) / (crop.w / 2), Math.abs(c.y) / (crop.h / 2))))
}

export function computeLayout(source: Size, edits: GeometryEdits, viewport: Size): Layout {
  const { customCrop, cropRatio, rotation, perspective } = edits
  let crop: Layout['crop']
  if (customCrop && customCrop.w > 0 && customCrop.h > 0) {
    crop = {
      x: customCrop.x * source.w,
      y: customCrop.y * source.h,
      w: customCrop.w * source.w,
      h: customCrop.h * source.h,
    }
  } else {
    // The ratio is meant for the finished photo, so a photo on its side is cropped the other way round
    if (Math.round(rotation / 90) % 2 !== 0) {
      const r = getCropRegion(source.h, source.w, cropRatio)
      crop = { x: r.sy, y: r.sx, w: r.sh, h: r.sw }
    } else {
      const r = getCropRegion(source.w, source.h, cropRatio)
      crop = { x: r.sx, y: r.sy, w: r.sw, h: r.sh }
    }
  }

  const cos = Math.abs(Math.cos(rad(rotation)))
  const sin = Math.abs(Math.sin(rad(rotation)))
  let rotatedW = crop.w * cos + crop.h * sin
  let rotatedH = crop.w * sin + crop.h * cos

  const p = perspective ?? { horizontal: 0, vertical: 0, rotation: 0 }
  const skewed = p.horizontal !== 0 || p.vertical !== 0 || p.rotation !== 0
  const fills = skewed && !!p.fill
  if (fills) {
    const shrink = shrinkToFill(crop, { w: rotatedW, h: rotatedH }, turnMatrix(edits))
    rotatedW /= shrink
    rotatedH /= shrink
  }
  const availW = Math.max(1, viewport.w - VIEWPORT_MARGIN)
  const availH = Math.max(1, viewport.h - VIEWPORT_MARGIN)
  const scale = Math.min(availW / rotatedW, availH / rotatedH, 1) * (skewed && !fills ? 0.88 : 1)

  return { crop, width: rotatedW * scale, height: rotatedH * scale, scale }
}

const MAX_ENLARGEMENT = 8

/**
 * How much larger to show a photo that is smaller than the space for it. Only for
 * the screen: layout pixels, and with them text sizes and exports, stay as they are.
 */
export function enlargementToFit(layout: Layout, viewport: Size): number {
  // Below this the photo was made smaller to fit, so it already fills the space
  if (layout.scale < 0.88) return 1
  const fit = Math.min((viewport.w - VIEWPORT_MARGIN) / layout.width, (viewport.h - VIEWPORT_MARGIN) / layout.height)
  return Math.min(MAX_ENLARGEMENT, Math.max(1, fit))
}

/** Matrix taking source pixels to layout pixels. */
export function sourceToLayout(layout: Layout, edits: GeometryEdits): Matrix {
  const { flipH, flipV } = edits
  let m = multiply([1, 0, 0, 1, layout.width / 2, layout.height / 2], turnMatrix(edits))
  m = multiply(m, [layout.scale * (flipH ? -1 : 1), 0, 0, layout.scale * (flipV ? -1 : 1), 0, 0])
  return multiply(m, [1, 0, 0, 1, -layout.crop.w / 2 - layout.crop.x, -layout.crop.h / 2 - layout.crop.y])
}

/** Smallest upright box around `box` after `m`. Exact for turns by right angles and flips. */
export function mapBox(m: Matrix, box: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const a = transformPoint(m, { x: box.x, y: box.y })
  const b = transformPoint(m, { x: box.x + box.w, y: box.y + box.h })
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

const NO_CROP = { cropRatio: 'original', customCrop: null, perspective: { horizontal: 0, vertical: 0, rotation: 0 } } as const

/** The edits as shown while the crop frame is being placed: the whole photo, only turned and flipped */
export function withoutCrop<T extends GeometryEdits>(edits: T): T {
  return { ...edits, ...NO_CROP }
}

/** Crop position (fractions of the source photo) → position on the whole photo as it is turned and flipped */
export function cropToScreen(edits: GeometryEdits): Matrix {
  const unit = { w: 1, h: 1 }
  const turned = withoutCrop(edits)
  // For a unit square, layout size and turns keep fractions as they are
  return sourceToLayout(computeLayout(unit, turned, { w: 100, h: 100 }), turned)
}

/** Corners of the finished picture on the whole photo, as fractions of it. Differs from the crop once the photo is straightened. */
export function frameInSource(layout: Layout, edits: GeometryEdits, source: Size): Point[] {
  const back = invert(sourceToLayout(layout, edits))
  return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => {
    const p = transformPoint(back, { x: x * layout.width, y: y * layout.height })
    return { x: p.x / source.w, y: p.y / source.h }
  })
}

export interface OutputSize {
  width: number
  height: number
  /** layout → output pixels, before any non-uniform resize */
  pixelRatio: number
  /** True when the device could not handle the size that was asked for */
  limited: boolean
}

export interface RenderLimits { maxDimension: number; maxPixels: number }

/**
 * Size of a full-quality render. Uses the photo's own pixels unless the Resize
 * tool asked for specific dimensions, and never exceeds what the device allows.
 */
export function computeOutputSize(layout: Layout, resize: EditState['resize'] | null | undefined, limits: RenderLimits): OutputSize {
  const resized = !!resize && resize.width > 0 && resize.height > 0
  const wantW = resized ? resize.width : layout.width / layout.scale
  const wantH = resized ? resize.height : layout.height / layout.scale
  // Aim slightly under the pixel limit so rounding both sides up cannot cross it.
  const pixelFit = (w: number, h: number): number => (w * h > limits.maxPixels ? Math.sqrt((limits.maxPixels * 0.999) / (w * h)) : 1)
  const fit = Math.min(1, limits.maxDimension / Math.max(wantW, wantH), pixelFit(wantW, wantH))
  const width = Math.max(1, Math.round(wantW * fit))
  const height = Math.max(1, Math.round(wantH * fit))
  // Render big enough to cover both axes, but never beyond the limits.
  const cover = Math.max(width / layout.width, height / layout.height)
  const pixelRatio = Math.min(
    cover * pixelFit(layout.width * cover, layout.height * cover),
    limits.maxDimension / Math.max(layout.width, layout.height),
  )
  return { width, height, pixelRatio, limited: fit < 1 }
}
