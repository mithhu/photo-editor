/** Which photo is in which cell of a collage, and how each fills its cell. */
import type { CellRect } from '../data/collageLayouts'
import type { RenderLimits, Size } from '../render/layout'

export interface PhotoView {
  /** 1 just fills the cell */
  zoom: number
  /** Which part shows: 0 is the left or top edge of the photo, 1 the right or bottom edge */
  x: number
  y: number
}

export const CENTERED: PhotoView = { zoom: 1, x: 0.5, y: 0.5 }
export const MAX_ZOOM = 4

export interface Placement<T> {
  /** One entry per cell */
  cells: (T | null)[]
  /** Photos without a cell, first in line first */
  waiting: T[]
}

export function emptyPlacement<T>(count: number): Placement<T> {
  return { cells: Array<T | null>(count).fill(null), waiting: [] }
}

/** Put photos that wait in the empty cells */
function fillGaps<T>(cells: (T | null)[], waiting: T[]): Placement<T> {
  const line = [...waiting]
  return { cells: cells.map((cell) => cell ?? line.shift() ?? null), waiting: line }
}

/** Switch to a layout with `count` cells without losing a photo */
export function changeCellCount<T>({ cells, waiting }: Placement<T>, count: number): Placement<T> {
  const kept = Array.from({ length: count }, (_, i) => cells[i] ?? null)
  const homeless = cells.slice(count).filter((cell) => cell !== null)
  return fillGaps(kept, [...homeless, ...waiting])
}

/** Add photos, the first to cell `at` in place of what is there. The rest go wherever there is room. */
export function addPhotos<T>({ cells, waiting }: Placement<T>, photos: T[], at: number | null): Placement<T> {
  if (at === null || photos.length === 0) return fillGaps(cells, [...waiting, ...photos])
  const [first, ...rest] = photos
  return fillGaps(cells.map((cell, i) => (i === at ? first : cell)), [...waiting, ...rest])
}

/** Swap a waiting photo with what is in a cell */
export function placeWaiting<T>({ cells, waiting }: Placement<T>, index: number, cell: number): Placement<T> {
  const out = cells[cell]
  const line = out === null ? waiting.filter((_, i) => i !== index) : waiting.map((photo, i) => (i === index ? out : photo))
  return { cells: cells.map((photo, i) => (i === cell ? waiting[index] : photo)), waiting: line }
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

/** Part of the photo that shows in a cell, in photo pixels. Never distorted. */
export function visiblePart(photo: Size, cell: Size, view: PhotoView): CellRect {
  const scale = Math.max(cell.w / photo.w, cell.h / photo.h) * view.zoom
  const w = Math.min(photo.w, cell.w / scale), h = Math.min(photo.h, cell.h / scale)
  return { x: (photo.w - w) * view.x, y: (photo.h - h) * view.y, w, h }
}

/** Drag the photo by (dx, dy), in the same units as the cell */
export function movePhoto(view: PhotoView, photo: Size, cell: Size, dx: number, dy: number): PhotoView {
  const scale = Math.max(cell.w / photo.w, cell.h / photo.h) * view.zoom
  const roomX = photo.w * scale - cell.w, roomY = photo.h * scale - cell.h
  return {
    ...view,
    x: roomX > 0.5 ? clamp(view.x - dx / roomX, 0, 1) : view.x,
    y: roomY > 0.5 ? clamp(view.y - dy / roomY, 0, 1) : view.y,
  }
}

/** Gap and corner sizes are chosen for a collage this wide on its short side, and grow with it */
const DESIGN_SIDE = 540

export const spacingScale = (size: Size): number => Math.min(size.w, size.h) / DESIGN_SIDE

/** Cell in pixels of a collage of `size`. The preview and the finished file both use this. */
export function cellPixels(cell: CellRect, size: Size, gap: number): CellRect {
  const g = gap * spacingScale(size)
  const left = cell.x > 0 ? g / 2 : g, top = cell.y > 0 ? g / 2 : g
  const right = cell.x + cell.w < 0.999 ? g / 2 : g, bottom = cell.y + cell.h < 0.999 ? g / 2 : g
  return {
    x: cell.x * size.w + left,
    y: cell.y * size.h + top,
    w: cell.w * size.w - left - right,
    h: cell.h * size.h - top - bottom,
  }
}

const LONGEST_SIDE = 4096

/** Size to make the collage at: at least `base`, and larger while a photo has more detail to show. */
export function collageSize(base: Size, placed: { photo: Size; cell: CellRect; view: PhotoView }[], gap: number, limits: RenderLimits): Size {
  const detail = placed.map(({ photo, cell, view }) => {
    const box = cellPixels(cell, base, gap)
    return visiblePart(photo, box, view).w / box.w
  })
  const largest = Math.min(LONGEST_SIDE, limits.maxDimension) / Math.max(base.w, base.h)
  const scale = Math.max(1, Math.min(largest, Math.sqrt(limits.maxPixels / (base.w * base.h)), Math.max(1, ...detail)))
  return { w: Math.floor(base.w * scale), h: Math.floor(base.h * scale) }
}
