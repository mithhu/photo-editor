/**
 * Finds the hair around a face without a model: hair is what looks like the area
 * just above the forehead, and neither like the skin nor like the background.
 * A bald head or hair that blends into the background gives an empty mask.
 */
import type { FaceKeypoint } from '../types'
import { FACE_REGIONS } from './faceMesh'
import type { FaceEllipse } from './faceReshape'

/** Brightness (halved, as hair is full of light and shade), blueness, redness */
type Look = [number, number, number]

/** How strongly each spot counts as hair, on a coarse grid over the picture */
export interface HairMask {
  width: number
  height: number
  values: Float32Array
}

/** Landmarks on the front of the cheeks, the nose and the chin, which hair and shadows rarely cover */
const SKIN_SPOTS = [50, 280, 205, 425, 4, 5, 199]

/** Landmarks along the upper edge of both eyebrows */
const BROW_TOPS = [70, 63, 105, 66, 107, 336, 296, 334, 293, 300]

/** Longest side of the grid */
const GRID = 320
/** Looks closer than this are taken for the same thing */
const SAME = 11

const smoothstep = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

const distance = (a: Look, b: Look): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const nearest = (look: Look, groups: Look[]): number => groups.reduce((d, g) => Math.min(d, distance(look, g)), Infinity)

/** Average looks of up to `count` groups of similar samples. Small groups are left out as chance. */
function groupLooks(samples: Look[], count: number, minShare = 0.06): Look[] {
  if (samples.length === 0) return []
  const sorted = [...samples].sort((a, b) => a[0] - b[0])
  let groups = Array.from({ length: count }, (_, i): Look => [...sorted[Math.floor(((i + 0.5) / count) * sorted.length)]])
  let sizes: number[] = []
  for (let round = 0; round < 8; round++) {
    const sums = groups.map((): [number, number, number, number] => [0, 0, 0, 0])
    for (const s of samples) {
      let best = 0
      for (let g = 1; g < groups.length; g++) if (distance(s, groups[g]) < distance(s, groups[best])) best = g
      sums[best][0] += s[0]; sums[best][1] += s[1]; sums[best][2] += s[2]; sums[best][3]++
    }
    sizes = sums.map((s) => s[3])
    groups = groups.map((g, i): Look => (sums[i][3] ? [sums[i][0] / sums[i][3], sums[i][1] / sums[i][3], sums[i][2] / sums[i][3]] : g))
  }
  return groups.filter((_, i) => sizes[i] >= samples.length * minShare)
}

function isInside(polygon: { x: number; y: number }[], x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j]
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

function blurGrid(values: Float32Array, width: number, height: number, radius: number): void {
  const pass = (lines: number, length: number, lineStep: number, step: number): void => {
    const line = new Float32Array(length)
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < length; i++) line[i] = values[l * lineStep + i * step]
      for (let i = 0; i < length; i++) {
        let sum = 0
        for (let k = -radius; k <= radius; k++) sum += line[Math.max(0, Math.min(length - 1, i + k))]
        values[l * lineStep + i * step] = sum / (radius * 2 + 1)
      }
    }
  }
  pass(height, width, width, 1)
  pass(width, height, 1, width)
}

/** Largest value within `radius` along rows and columns, or the smallest */
function spread(values: Float32Array, width: number, height: number, radius: number, pick: (a: number, b: number) => number): void {
  const pass = (lines: number, length: number, lineStep: number, step: number): void => {
    const line = new Float32Array(length)
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < length; i++) line[i] = values[l * lineStep + i * step]
      for (let i = 0; i < length; i++) {
        let v = line[i]
        for (let k = Math.max(0, i - radius); k <= Math.min(length - 1, i + radius); k++) v = pick(v, line[k])
        values[l * lineStep + i * step] = v
      }
    }
  }
  pass(height, width, width, 1)
  pass(width, height, 1, width)
}

/** `data` is RGBA. Returns null when there is no hair to be found. */
export function findHair(data: Uint8ClampedArray, width: number, height: number, keypoints: FaceKeypoint[], face: FaceEllipse): HairMask | null {
  const cell = Math.max(1, Math.max(width, height) / GRID)
  const w = Math.max(1, Math.floor(width / cell)), h = Math.max(1, Math.floor(height / cell))
  const looks: Look[] = new Array(w * h)
  const solid = new Uint8Array(w * h)
  for (let gy = 0; gy < h; gy++) {
    for (let gx = 0; gx < w; gx++) {
      let r = 0, g = 0, b = 0, a = 0
      const x1 = Math.max(Math.floor((gx + 1) * cell), Math.floor(gx * cell) + 1), y1 = Math.max(Math.floor((gy + 1) * cell), Math.floor(gy * cell) + 1)
      for (let y = Math.floor(gy * cell); y < y1; y++) {
        for (let x = Math.floor(gx * cell); x < x1; x++) {
          const i = (y * width + x) * 4, alpha = data[i + 3]
          r += data[i] * alpha; g += data[i + 1] * alpha; b += data[i + 2] * alpha; a += alpha
        }
      }
      const area = (x1 - Math.floor(gx * cell)) * (y1 - Math.floor(gy * cell))
      solid[gy * w + gx] = a > area * 128 ? 1 : 0
      if (a) { r /= a; g /= a; b /= a }
      const light = 0.299 * r + 0.587 * g + 0.114 * b
      looks[gy * w + gx] = [light / 2, (b - light) * 0.564, (r - light) * 0.713]
    }
  }

  const cx = face.cx / cell, cy = face.cy / cell, rx = face.rx / cell, ry = face.ry / cell
  const points = (region: string): { x: number; y: number }[] =>
    FACE_REGIONS[region].map((i) => keypoints[i]).filter(Boolean).map((p) => ({ x: p.x / cell, y: p.y / cell }))
  const oval = points('faceOval')
  const brows = BROW_TOPS.map((i) => ({ x: keypoints[i].x / cell, y: keypoints[i].y / cell }))
  if (oval.length < 10) return null
  const foreheadY = Math.min(...oval.map((p) => p.y))
  const browAbove = (x: number): number => brows.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).y

  const collect = (accept: (x: number, y: number) => boolean): Look[] => {
    const found: Look[] = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid[y * w + x] && accept(x, y)) found.push(looks[y * w + x])
    return found
  }
  const spots = SKIN_SPOTS.map((i) => ({ x: keypoints[i].x / cell, y: keypoints[i].y / cell }))
  const skin = groupLooks(collect((x, y) => spots.some((p) => Math.abs(p.x - x) < rx * 0.08 && Math.abs(p.y - y) < rx * 0.08)), 3, 0.15)
  const background = groupLooks(collect((x, y) => y < cy - ry * 0.4 && (y < h * 0.05 || x < w * 0.05 || x > w * 0.95)), 4)
  const isSeed = (x: number, y: number): boolean => Math.abs(x - cx) < rx * 0.6 && y < foreheadY - ry * 0.04 && y > foreheadY - ry * 0.35
  const seeds = collect(isSeed)
  const hair = groupLooks(seeds, 5).filter((g) => nearest(g, skin) > SAME && nearest(g, background) > SAME)
  // When much of it could just as well be skin or background, the result would be patchy
  const clear = seeds.filter((s) => nearest(s, hair) < Math.min(nearest(s, skin), nearest(s, background))).length
  if (hair.length === 0 || clear < seeds.length * 0.75) return null

  const values = new Float32Array(w * h)
  const reachable = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (!solid[p]) continue
      // Around the head, fading out towards the shoulders and above
      const reach = Math.hypot((x - cx) / (rx * 1.85), (y - (cy - ry * 0.4)) / (ry * 1.7))
      let weight = 1 - smoothstep(0.8, 1, reach)
      // A fringe may hang over the forehead, but brows and lashes are not hair to change
      if (weight > 0 && y > foreheadY && isInside(oval, x, y)) {
        const browY = browAbove(x)
        weight *= 1 - smoothstep(browY - ry * 0.07, browY - ry * 0.02, y)
      }
      // Below the ears, only the sides: a shaded neck can look like hair
      if (y > cy) weight *= smoothstep(0.85, 1.05, Math.abs(x - cx) / rx)
      if (weight <= 0) continue
      reachable[p] = weight
      const own = nearest(looks[p], hair), other = Math.min(nearest(looks[p], skin), nearest(looks[p], background))
      values[p] = weight * smoothstep(-0.15, 0.3, (other - own) / (other + own + 1))
    }
  }

  blurGrid(values, w, h, 1)
  // Only what is joined to the hair above the forehead: something behind the person may have its colour
  const joined = new Uint8Array(w * h)
  const queue: number[] = []
  const visit = (p: number): void => { if (!joined[p] && values[p] > 0.25) { joined[p] = 1; queue.push(p) } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isSeed(x, y)) visit(y * w + x)
  while (queue.length) {
    const p = queue.pop()!, x = p % w
    if (x > 0) visit(p - 1)
    if (x < w - 1) visit(p + 1)
    if (p >= w) visit(p - w)
    if (p < w * (h - 1)) visit(p + w)
  }
  for (let p = 0; p < values.length; p++) if (!joined[p]) values[p] = 0
  // Shiny strands can pass for skin: fill gaps that have hair all around
  const gap = Math.max(1, Math.round(rx * 0.16))
  const filled = Float32Array.from(values)
  spread(filled, w, h, gap, Math.max)
  spread(filled, w, h, gap, Math.min)
  for (let p = 0; p < values.length; p++) values[p] = Math.max(values[p], Math.min(filled[p], reachable[p]))
  blurGrid(values, w, h, 2)
  return { width: w, height: h, values }
}

/** Value at a position given as fractions of the picture */
export function hairAt({ width, height, values }: HairMask, u: number, v: number): number {
  const x = Math.max(0, Math.min(width - 1, u * width - 0.5)), y = Math.max(0, Math.min(height - 1, v * height - 0.5))
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1)
  const tx = x - x0, ty = y - y0
  return (values[y0 * width + x0] * (1 - tx) + values[y0 * width + x1] * tx) * (1 - ty)
    + (values[y1 * width + x0] * (1 - tx) + values[y1 * width + x1] * tx) * ty
}
