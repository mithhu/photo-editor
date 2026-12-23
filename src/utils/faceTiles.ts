/**
 * The face model shrinks what it looks at to a small square, so it misses faces
 * narrower than about a ninth of the photo. Looking at parts of the photo finds those.
 */
import type { DetectedFace, FaceKeypoint } from '../types'

export interface Tile { x: number; y: number; w: number; h: number }

/** Share of the longest side one part covers */
const TILE = 0.4
/** Parts overlap by more than a face missed in the whole photo, so no face is only ever cut in half */
const MAX_STEP = 0.24
const MAX_FACES = 8

function starts(length: number, tile: number, maxStep: number): number[] {
  const room = length - tile
  if (room <= 0) return [0]
  const steps = Math.ceil(room / maxStep)
  return Array.from({ length: steps + 1 }, (_, i) => (room * i) / steps)
}

export function faceTiles(width: number, height: number): Tile[] {
  const long = Math.max(width, height)
  const side = long * TILE
  const columns = starts(width, side, long * MAX_STEP), rows = starts(height, side, long * MAX_STEP)
  return rows.flatMap((y) => columns.map((x) => ({ x, y, w: Math.min(side, width), h: Math.min(side, height) })))
}

interface Bounds { cx: number; cy: number; width: number; height: number }

function boundsOf(keypoints: FaceKeypoint[]): Bounds {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y } of keypoints) {
    left = Math.min(left, x); right = Math.max(right, x)
    top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return { cx: (left + right) / 2, cy: (top + bottom) / 2, width: right - left, height: bottom - top }
}

/** Faces seen in several parts are kept once, from the part that shows them best. Largest face first. */
export function mergeFaces(found: { face: DetectedFace; tile: Tile }[]): DetectedFace[] {
  const candidates = found.map(({ face, tile }) => {
    const bounds = boundsOf(face.keypoints)
    const offCentre = Math.max(Math.abs(bounds.cx - tile.x - tile.w / 2) / tile.w, Math.abs(bounds.cy - tile.y - tile.h / 2) / tile.h)
    return { face, bounds, offCentre }
  }).sort((a, b) => a.offCentre - b.offCentre)
  const kept: typeof candidates = []
  for (const c of candidates) {
    const seen = kept.some(({ bounds: k }) =>
      Math.abs(k.cx - c.bounds.cx) < (k.width + c.bounds.width) / 4 && Math.abs(k.cy - c.bounds.cy) < (k.height + c.bounds.height) / 4)
    if (!seen) kept.push(c)
  }
  return kept.sort((a, b) => b.bounds.width - a.bounds.width).slice(0, MAX_FACES).map(({ face }) => face)
}
