/** Decides which part of the photo to work on when removing something. */
import type { Point, Size } from './layout'

export interface Area { x: number; y: number; w: number; h: number }

export type AreaPlan = { area: Area } | { problem: string }

export const TOO_BIG = 'That area is too big to fill in one go. Try removing it in smaller parts.'
export const TOO_LITTLE_LEFT = 'There is too little of the photo left around that to fill it in. Try a smaller area.'

/** Working memory is a few hundred MB at this size */
const MAX_FILL_PIXELS = 12_000_000
const MIN_CONTEXT = 64

/** Pixels covered by a painted line, clipped to the photo. Null when it is all outside. */
export function strokeBounds(points: Point[], radius: number, photo: Size): Area | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const p of points) {
    left = Math.min(left, p.x - radius)
    top = Math.min(top, p.y - radius)
    right = Math.max(right, p.x + radius)
    bottom = Math.max(bottom, p.y + radius)
  }
  return clip(left, top, right, bottom, photo)
}

/** Pixels covered by a selection mask that spans the whole photo. */
export function maskBounds(mask: Uint8Array, size: Size, photo: Size): Area | null {
  let left = size.w, top = size.h, right = -1, bottom = -1
  for (let y = 0; y < size.h; y++) {
    for (let x = 0; x < size.w; x++) {
      if (mask[y * size.w + x] < 128) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = y
    }
  }
  if (right < 0) return null
  const kx = photo.w / size.w, ky = photo.h / size.h
  return clip(left * kx, top * ky, (right + 1) * kx, (bottom + 1) * ky, photo)
}

function clip(left: number, top: number, right: number, bottom: number, photo: Size): Area | null {
  const x = Math.max(0, Math.floor(left)), y = Math.max(0, Math.floor(top))
  const w = Math.min(photo.w, Math.ceil(right)) - x, h = Math.min(photo.h, Math.ceil(bottom)) - y
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

/** The hole plus as much of its surroundings as is useful and affordable. */
export function planArea(hole: Area, photo: Size, maxCanvasPixels: number): AreaPlan {
  // Phones have tighter canvas limits and less memory to match.
  const budget = Math.min(MAX_FILL_PIXELS, maxCanvasPixels / 4)
  if (hole.w * hole.h > budget) return { problem: TOO_BIG }
  const around = (margin: number): Area => {
    const x = Math.max(0, hole.x - margin), y = Math.max(0, hole.y - margin)
    return { x, y, w: Math.min(photo.w, hole.x + hole.w + margin) - x, h: Math.min(photo.h, hole.y + hole.h + margin) - y }
  }
  let margin = Math.max(MIN_CONTEXT, hole.w, hole.h)
  let area = around(margin)
  while (area.w * area.h > budget * 1.5 && margin > MIN_CONTEXT) {
    margin = Math.max(MIN_CONTEXT, Math.floor(margin * 0.8))
    area = around(margin)
  }
  return { area }
}
