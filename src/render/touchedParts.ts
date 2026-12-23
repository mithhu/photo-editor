/**
 * Which parts of the photo retouching changed. The preview draws the original
 * photo and only these parts from the retouched copy: browsers scale the two
 * slightly differently, so drawing all of the copy would shift the whole picture.
 */
import type { RetouchOp } from '../types'
import type { Size } from './layout'
import type { PhotoSource } from './retouch'

/** Boxes in fractions of the photo */
export interface Box { x: number; y: number; w: number; h: number }

export interface PhotoPatch { source: PhotoSource; parts: Box[] }

const TILES = 128

interface Grid { cols: number; rows: number }

function gridFor({ w, h }: Size): Grid {
  const tile = Math.max(1, Math.max(w, h) / TILES)
  return { cols: Math.ceil(w / tile), rows: Math.ceil(h / tile) }
}

const clampTile = (v: number, count: number): number => Math.max(0, Math.min(count - 1, Math.floor(v)))

/** Mark the tiles a box touches, and those within half a tile of it, as scaling mixes neighbouring pixels */
function mark(tiles: Uint8Array, { cols, rows }: Grid, x0: number, y0: number, x1: number, y1: number): void {
  if (x1 < 0 || y1 < 0 || x0 > 1 || y0 > 1) return
  const left = clampTile(x0 * cols - 0.5, cols), right = clampTile(x1 * cols + 0.5, cols)
  const top = clampTile(y0 * rows - 0.5, rows), bottom = clampTile(y1 * rows + 0.5, rows)
  for (let y = top; y <= bottom; y++) tiles.fill(1, y * cols + left, y * cols + right + 1)
}

function markOp(tiles: Uint8Array, grid: Grid, op: RetouchOp, size: Size): void {
  if (op.type === 'heal') {
    const rx = Math.max(op.radius, 1 / size.w) + 1 / size.w
    const ry = rx * size.w / size.h
    op.points.forEach((p) => mark(tiles, grid, p.x - rx, p.y - ry, p.x + rx, p.y + ry))
    return
  }
  if (op.type === 'remove') {
    const runs = new Uint32Array(op.runs)
    for (let i = 0, at = 0; i < runs.length; i += 2) {
      let from = at + runs[i]
      at = from + runs[i + 1]
      while (from < at) {
        const row = Math.floor(from / op.width)
        const to = Math.min(at, (row + 1) * op.width)
        const y = op.y + (row / op.height) * op.h
        const x = op.x + ((from % op.width) / op.width) * op.w
        mark(tiles, grid, x, y, x + ((to - from) / op.width) * op.w, y + op.h / op.height)
        from = to
      }
    }
    return
  }
  const mask = new Uint8Array(op.mask)
  for (let y = 0; y < op.height; y++) {
    const row = y * op.width
    for (let x = 0; x < op.width; x++) {
      if (!mask[row + x]) continue
      const from = x
      while (x + 1 < op.width && mask[row + x + 1]) x++
      mark(tiles, grid, from / op.width, y / op.height, (x + 1) / op.width, (y + 1) / op.height)
    }
  }
}

const finished = new WeakMap<RetouchOp, { key: string; tiles: Uint8Array }>()

function tilesOf(op: RetouchOp, grid: Grid, size: Size, stillGrowing: boolean): Uint8Array {
  const key = `${size.w}x${size.h}`
  const known = finished.get(op)
  if (known?.key === key) return known.tiles
  const tiles = new Uint8Array(grid.cols * grid.rows)
  markOp(tiles, grid, op, size)
  if (!stillGrowing) finished.set(op, { key, tiles })
  return tiles
}

/** `stillGrowing`: the operation is a stroke being painted, so it must be looked at again next time */
export function touchedParts(ops: RetouchOp[], size: Size, stillGrowing = false): Box[] {
  const grid = gridFor(size)
  const { cols, rows } = grid
  const all = new Uint8Array(cols * rows)
  for (const op of ops) {
    const tiles = tilesOf(op, grid, size, stillGrowing)
    for (let i = 0; i < all.length; i++) all[i] |= tiles[i]
  }
  const parts: Box[] = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (!all[y * cols + x]) continue
      const from = x
      while (x + 1 < cols && all[y * cols + x + 1]) x++
      parts.push({ x: from / cols, y: y / rows, w: (x + 1 - from) / cols, h: 1 / rows })
    }
  }
  return parts
}

/** Swap parts of a photo that spans `photo.w` by `photo.h` units from the origin for those of a changed copy. */
export function drawPatches(ctx: CanvasRenderingContext2D, patches: PhotoPatch[], photo: Size): void {
  for (const { source, parts } of patches) {
    if (!parts.length) continue
    ctx.save()
    ctx.beginPath()
    parts.forEach((p) => ctx.rect(p.x * photo.w, p.y * photo.h, p.w * photo.w, p.h * photo.h))
    ctx.clip()
    // Taking away and adding the same share leaves no seam where the edge crosses a pixel, also on see-through photos
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillRect(0, 0, photo.w, photo.h)
    ctx.globalCompositeOperation = 'lighter'
    ctx.drawImage(source, 0, 0, photo.w, photo.h)
    ctx.restore()
  }
}
