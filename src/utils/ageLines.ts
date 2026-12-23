/** Where wrinkles go on a face. Placed from the landmarks, along the face itself, so a tilted head works too. */
import type { FaceKeypoint } from '../types'

interface Point { x: number; y: number }

export interface Crease {
  points: Point[]
  /** Width in the middle, in pixels; it tapers off towards both ends */
  width: number
  /** 0 to 1 */
  depth: number
  /** May be hidden by hair */
  forehead?: boolean
}

/** Wrinkles that only show at higher ages start at this strength */
const LATE = 0.25

/** Points along a smooth curve through three points */
function curve(from: Point, via: Point, to: Point): Point[] {
  // The control point that makes the curve pass through `via`
  const cx = 2 * via.x - (from.x + to.x) / 2, cy = 2 * via.y - (from.y + to.y) / 2
  return Array.from({ length: 17 }, (_, i) => {
    const t = i / 16, u = 1 - t
    return { x: u * u * from.x + 2 * u * t * cx + t * t * to.x, y: u * u * from.y + 2 * u * t * cy + t * t * to.y }
  })
}

/** All wrinkles for a face at `strength` from 0 to 1. Needs the 468 landmarks. */
export function findCreases(kp: FaceKeypoint[], strength: number): Crease[] {
  const size = Math.hypot(kp[454].x - kp[234].x, kp[454].y - kp[234].y)
  const span = Math.hypot(kp[263].x - kp[33].x, kp[263].y - kp[33].y)
  if (size < 1 || span < 1) return []
  const right = { x: (kp[263].x - kp[33].x) / span, y: (kp[263].y - kp[33].y) / span }
  /** A landmark moved to the right and down, in face widths */
  const at = (p: Point, across: number, down: number): Point => ({
    x: p.x + (right.x * across - right.y * down) * size,
    y: p.y + (right.y * across + right.x * down) * size,
  })
  const between = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  const creases: Crease[] = []
  const add = (from: Point, via: Point, to: Point, width: number, depth: number): void => {
    creases.push({ points: curve(from, via, to), width: width * size, depth })
  }
  const late = Math.max(0, (strength - LATE) / (1 - LATE))

  // Forehead: lines that follow the brows, up to the hairline
  const lines = strength > 0.6 ? [0.22, 0.42, 0.62, 0.8] : [0.25, 0.5, 0.72]
  lines.forEach((t, i) => {
    const uneven = i % 2 ? 0.012 : -0.008
    add(between(kp[105], kp[103], t), at(between(kp[9], kp[10], t), uneven * 2, uneven), between(kp[334], kp[332], t), 0.018, 0.6 - i * 0.07)
    creases[creases.length - 1].forehead = true
  })

  for (const side of [
    { sign: -1, outer: 33, inner: 133, under: 145, brow: 55, nose: 129, fold: 206, foldEnd: 212, mouth: 61, jaw: 211 },
    { sign: 1, outer: 263, inner: 362, under: 374, brow: 285, nose: 358, fold: 426, foldEnd: 432, mouth: 291, jaw: 431 },
  ]) {
    const { sign } = side
    // Between the brows
    add(at(kp[side.brow], -sign * 0.02, -0.035), at(kp[side.brow], -sign * 0.03, 0), at(kp[side.brow], -sign * 0.025, 0.045), 0.016, 0.45)
    // Crow's feet
    for (const [i, turn] of [-0.55, -0.12, 0.3, 0.7].entries()) {
      if (i === 3 && late === 0) continue
      const reach = 0.1 - Math.abs(i - 1) * 0.012
      const start = at(kp[side.outer], sign * 0.028, turn * 0.03)
      add(start, at(start, sign * reach * 0.55, turn * reach * 0.45), at(start, sign * reach, turn * reach * 1.15), 0.012, 0.6)
    }
    // Under the eyes: the edge of the bag, and a finer line above it
    add(at(kp[side.inner], sign * 0.015, 0.045), at(kp[side.under], 0, 0.085), at(kp[side.outer], -sign * 0.005, 0.055), 0.026, 0.5)
    add(at(kp[side.inner], sign * 0.03, 0.025), at(kp[side.under], 0, 0.042), at(kp[side.outer], -sign * 0.02, 0.025), 0.012, 0.35)
    // From the nose around the mouth
    add(at(kp[side.nose], sign * 0.015, -0.01), kp[side.fold], at(kp[side.mouth], sign * 0.07, 0.03), 0.034, 0.75)
    // From the corners of the mouth down
    add(at(kp[side.mouth], sign * 0.012, 0.015), at(kp[side.mouth], sign * 0.03, 0.06), at(kp[side.mouth], sign * 0.028, 0.12), 0.026, 0.2 + 0.2 * late)
  }
  return creases
}
