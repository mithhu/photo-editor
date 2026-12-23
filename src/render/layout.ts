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
    const r = getCropRegion(source.w, source.h, cropRatio)
    crop = { x: r.sx, y: r.sy, w: r.sw, h: r.sh }
  }

  const cos = Math.abs(Math.cos(rad(rotation)))
  const sin = Math.abs(Math.sin(rad(rotation)))
  const rotatedW = crop.w * cos + crop.h * sin
  const rotatedH = crop.w * sin + crop.h * cos

  const p = perspective ?? { horizontal: 0, vertical: 0, rotation: 0 }
  const skewed = p.horizontal !== 0 || p.vertical !== 0 || p.rotation !== 0
  const availW = Math.max(1, viewport.w - VIEWPORT_MARGIN)
  const availH = Math.max(1, viewport.h - VIEWPORT_MARGIN)
  const scale = Math.min(availW / rotatedW, availH / rotatedH, 1) * (skewed ? 0.88 : 1)

  return { crop, width: rotatedW * scale, height: rotatedH * scale, scale }
}

/** Matrix taking source pixels to layout pixels. */
export function sourceToLayout(layout: Layout, edits: GeometryEdits): Matrix {
  const { rotation, flipH, flipV, perspective } = edits
  const p = perspective ?? { horizontal: 0, vertical: 0, rotation: 0 }
  const rotate = (deg: number): Matrix => {
    const c = Math.cos(rad(deg)), s = Math.sin(rad(deg))
    return [c, s, -s, c, 0, 0]
  }
  let m: Matrix = [1, 0, 0, 1, layout.width / 2, layout.height / 2]
  m = multiply(m, rotate(rotation))
  if (p.rotation) m = multiply(m, rotate(p.rotation))
  if (p.horizontal) m = multiply(m, [1, 0, Math.tan(rad(p.horizontal)), 1, 0, 0])
  if (p.vertical) m = multiply(m, [1, Math.tan(rad(p.vertical)), 0, 1, 0, 0])
  m = multiply(m, [layout.scale * (flipH ? -1 : 1), 0, 0, layout.scale * (flipV ? -1 : 1), 0, 0])
  return multiply(m, [1, 0, 0, 1, -layout.crop.w / 2 - layout.crop.x, -layout.crop.h / 2 - layout.crop.y])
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
