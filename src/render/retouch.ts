/**
 * Non-destructive retouching. Healing strokes, removed objects and magic-wand edits are stored
 * in EditState as operations in source-photo coordinates and replayed onto a
 * copy of the photo, so they keep full resolution, survive crop/rotate changes
 * and can be undone like any other edit.
 */
import type { HealOp, RetouchOp, SelectionEdit, SelectionOp } from '../types'
import { getRenderLimits } from './limits'
import { applyRemoval } from './removalPatch'
import { invert, type Matrix, type Point, type Size } from './layout'

export type PhotoSource = HTMLImageElement | HTMLCanvasElement

const MAX_MASK_DIMENSION = 2048

export function sourceSize(source: PhotoSource): Size {
  return source instanceof HTMLImageElement
    ? { w: source.naturalWidth, h: source.naturalHeight }
    : { w: source.width, h: source.height }
}

/** Size a copy of the photo is made at: its own, unless that exceeds what this device can draw or a smaller size is asked for. */
export function workingSize(source: PhotoSource, limit: { scale?: number; maxPixels?: number } = {}): Size {
  const size = sourceSize(source)
  const { maxDimension, maxPixels: deviceMax } = getRenderLimits()
  const maxPixels = Math.min(deviceMax, limit.maxPixels ?? Infinity)
  const fit = Math.min(limit.scale ?? 1, 1, maxDimension / Math.max(size.w, size.h), Math.sqrt(maxPixels / (size.w * size.h)))
  return { w: Math.max(1, Math.floor(size.w * fit)), h: Math.max(1, Math.floor(size.h * fit)) }
}

export function cloneToCanvas(source: PhotoSource, limit: { scale?: number; maxPixels?: number } = {}): HTMLCanvasElement {
  const { w, h } = workingSize(source, limit)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, w, h)
  return canvas
}

/** Give a canvas' memory back at once instead of when the browser gets round to it. It can't be used afterwards. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = canvas.height = 0
}

/** Blend a soft circular dab copied from `from` into `to`. Buffers share one size. */
export function blendDab(to: Uint8ClampedArray, from: Uint8ClampedArray, width: number, height: number, cx: number, cy: number, radius: number): void {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dist = Math.hypot(x - cx, y - cy)
      if (dist >= radius) continue
      const i = (y * width + x) * 4
      if (from[i + 3] === 0) continue
      const falloff = 1 - dist / radius
      const alpha = falloff * falloff * 0.7
      to[i] = to[i] * (1 - alpha) + from[i] * alpha
      to[i + 1] = to[i + 1] * (1 - alpha) + from[i + 1] * alpha
      to[i + 2] = to[i + 2] * (1 - alpha) + from[i + 2] * alpha
    }
  }
}

export interface HealSession {
  canvas: HTMLCanvasElement
  dab: (p: Point) => void
  /** Free the copy samples are taken from. */
  finish: () => void
  /** Free everything, including the canvas. */
  close: () => void
}

/** Pixels a finished stroke samples from, or null if they are all outside the photo */
export function sampledArea(op: HealOp, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  const reach = Math.max(1, op.radius * w) + 2
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const p of op.points) {
    left = Math.min(left, p.x); right = Math.max(right, p.x)
    top = Math.min(top, p.y); bottom = Math.max(bottom, p.y)
  }
  const x0 = Math.max(0, Math.floor((left + op.dx) * w - reach)), y0 = Math.max(0, Math.floor((top + op.dy) * h - reach))
  const x1 = Math.min(w, Math.ceil((right + op.dx) * w + reach)), y1 = Math.min(h, Math.ceil((bottom + op.dy) * h + reach))
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null
}

/**
 * Start a clone stroke on `canvas`; samples always come from its state at the start.
 * `area` limits the copy kept for that, which otherwise is as big as the photo.
 */
export function beginHeal(
  canvas: HTMLCanvasElement,
  op: Pick<HealOp, 'dx' | 'dy' | 'radius'>,
  area = { x: 0, y: 0, w: canvas.width, h: canvas.height },
): HealSession {
  const snapshot = document.createElement('canvas')
  snapshot.width = area.w
  snapshot.height = area.h
  snapshot.getContext('2d', { willReadFrequently: true })!.drawImage(canvas, -area.x, -area.y)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const from = snapshot.getContext('2d', { willReadFrequently: true })!
  const { width: w, height: h } = canvas
  const radius = Math.max(1, op.radius * w)
  const offX = Math.round(op.dx * w)
  const offY = Math.round(op.dy * h)

  return {
    canvas,
    dab: (p) => {
      const cx = Math.round(p.x * w), cy = Math.round(p.y * h)
      const x0 = Math.max(0, Math.floor(cx - radius)), y0 = Math.max(0, Math.floor(cy - radius))
      const x1 = Math.min(w, Math.ceil(cx + radius) + 1), y1 = Math.min(h, Math.ceil(cy + radius) + 1)
      if (x1 <= x0 || y1 <= y0) return
      const dest = ctx.getImageData(x0, y0, x1 - x0, y1 - y0)
      const src = from.getImageData(x0 + offX - area.x, y0 + offY - area.y, x1 - x0, y1 - y0)
      blendDab(dest.data, src.data, dest.width, dest.height, cx - x0, cy - y0, radius)
      ctx.putImageData(dest, x0, y0)
    },
    finish: () => releaseCanvas(snapshot),
    close: () => {
      releaseCanvas(snapshot)
      releaseCanvas(canvas)
    },
  }
}

export function maskToCanvas(mask: Uint8Array, w: number, h: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const data = ctx.createImageData(w, h)
  for (let i = 0; i < mask.length; i++) data.data[i * 4 + 3] = mask[i]
  ctx.putImageData(data, 0, 0)
  return canvas
}

/** Convert a selection made on the preview into a reusable source-space edit. */
export function selectionToEdit(
  op: SelectionOp,
  mask: ArrayBuffer,
  maskSize: Size,
  layoutSize: Size,
  toLayout: Matrix,
  source: Size,
): SelectionEdit {
  const k = Math.min(1, MAX_MASK_DIMENSION / Math.max(source.w, source.h))
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(source.w * k))
  out.height = Math.max(1, Math.round(source.h * k))
  const ctx = out.getContext('2d', { willReadFrequently: true })!
  ctx.scale(out.width / source.w, out.height / source.h)
  ctx.transform(...invert(toLayout))
  ctx.scale(layoutSize.w / maskSize.w, layoutSize.h / maskSize.h)
  ctx.drawImage(maskToCanvas(new Uint8Array(mask), maskSize.w, maskSize.h), 0, 0)
  const pixels = ctx.getImageData(0, 0, out.width, out.height).data
  const result = new Uint8Array(out.width * out.height)
  for (let i = 0; i < result.length; i++) result[i] = pixels[i * 4 + 3]
  return { type: 'selection', op, mask: result.buffer, width: out.width, height: out.height }
}

/** Apply a selection edit to raw pixels; `mask` holds one alpha value per pixel. */
export function applySelectionPixels(d: Uint8ClampedArray, maskRgba: Uint8ClampedArray, op: SelectionOp): void {
  for (let i = 0; i < d.length; i += 4) {
    const a = maskRgba[i + 3] / 255
    if (a === 0) continue
    if (op === 'erase') {
      d[i + 3] = d[i + 3] * (1 - a)
    } else if (op === 'desaturate') {
      const gray = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
      for (let c = 0; c < 3; c++) d[i + c] += (gray - d[i + c]) * a
    } else {
      const delta = (op === 'brighten' ? 30 : -30) * a
      for (let c = 0; c < 3; c++) d[i + c] += delta
    }
  }
}

export function applyRetouchOp(canvas: HTMLCanvasElement, op: RetouchOp): void {
  if (op.type === 'heal') {
    const area = sampledArea(op, canvas.width, canvas.height)
    if (!area) return
    const session = beginHeal(canvas, op, area)
    op.points.forEach(session.dab)
    session.finish()
    return
  }
  if (op.type === 'remove') {
    applyRemoval(canvas, op)
    return
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const scaled = document.createElement('canvas')
  scaled.width = canvas.width
  scaled.height = canvas.height
  const sctx = scaled.getContext('2d', { willReadFrequently: true })!
  sctx.drawImage(maskToCanvas(new Uint8Array(op.mask), op.width, op.height), 0, 0, canvas.width, canvas.height)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  applySelectionPixels(image.data, sctx.getImageData(0, 0, canvas.width, canvas.height).data, op.op)
  ctx.putImageData(image, 0, 0)
  releaseCanvas(scaled)
}

let cache: { source: PhotoSource; key: string; applied: RetouchOp[]; canvas: HTMLCanvasElement } | null = null

/** The photo with retouching applied, reusing earlier work when ops were only added. */
export function getRetouchedSource(source: PhotoSource, ops: RetouchOp[] | undefined): PhotoSource {
  if (!ops?.length) return source
  const key = source instanceof HTMLImageElement ? source.src : ''
  const reusable = cache && cache.source === source && cache.key === key
    && cache.applied.length <= ops.length && cache.applied.every((op, i) => op === ops[i])
  if (reusable && cache!.applied.length === ops.length) return cache!.canvas
  // A new canvas identity tells consumers (face effects, preview cache) the pixels changed.
  // The old one is only needed as a starting point; keeping both would double the memory.
  const previous = cache?.canvas
  const canvas = cloneToCanvas(reusable ? cache!.canvas : source)
  if (previous) releaseCanvas(previous)
  ops.slice(reusable ? cache!.applied.length : 0).forEach((op) => applyRetouchOp(canvas, op))
  cache = { source, key, applied: [...ops], canvas }
  return canvas
}

/** Forget the retouched copy, such as when its photo is closed. */
export function releaseRetouched(): void {
  if (cache) releaseCanvas(cache.canvas)
  cache = null
}
