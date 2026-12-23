import type { CropBox } from './cropUtils'

const MIN_SIZE = 0.05

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

export function moveCrop(box: CropBox, dx: number, dy: number): CropBox {
  return { ...box, x: clamp(box.x + dx, 0, 1 - box.w), y: clamp(box.y + dy, 0, 1 - box.h) }
}

/**
 * Drag one handle ('n', 'se', ...) of the crop frame. All values are fractions of
 * the photo; `shape` is the width ÷ height to keep, also in fractions, or null.
 * The frame never leaves the photo, and never gives up its shape to stay inside.
 */
export function resizeCrop(box: CropBox, handle: string, dx: number, dy: number, shape: number | null): CropBox {
  const west = handle.includes('w'), east = handle.includes('e')
  const north = handle.includes('n'), south = handle.includes('s')
  const right = box.x + box.w, bottom = box.y + box.h
  const maxW = west ? right : east ? 1 - box.x : 1
  const maxH = north ? bottom : south ? 1 - box.y : 1
  let w = box.w + (west ? -dx : east ? dx : 0)
  let h = box.h + (north ? -dy : south ? dy : 0)

  if (shape) {
    const followWidth = !(north || south) || ((west || east) && Math.abs(dx) >= Math.abs(dy))
    const widest = Math.min(maxW, maxH * shape)
    w = clamp(followWidth ? w : h * shape, Math.min(widest, Math.max(MIN_SIZE, MIN_SIZE * shape)), widest)
    h = w / shape
  } else {
    w = clamp(w, MIN_SIZE, maxW)
    h = clamp(h, MIN_SIZE, maxH)
  }

  // The opposite side stays put; an edge handle grows the other direction from the middle
  const x = west ? right - w : east ? box.x : clamp(box.x + (box.w - w) / 2, 0, 1 - w)
  const y = north ? bottom - h : south ? box.y : clamp(box.y + (box.h - h) / 2, 0, 1 - h)
  return { x: Math.max(0, x), y: Math.max(0, y), w, h }
}
