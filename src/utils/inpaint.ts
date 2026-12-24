/**
 * Fills a hole in a photo from its surroundings, without a model.
 *
 * PatchMatch (Barnes et al. 2009) inside a coarse-to-fine loop (Wexler et al.
 * 2007): every 7x7 patch touching the hole is matched to the most similar patch
 * outside it, and the matches vote on the colour of each missing pixel. Coarse
 * levels settle the structure. Fine levels with many pixels only adjust the
 * matches found below them, so a big hole still gets real full-size texture.
 */

import type { Engine } from '../engine/engine'
import { evenOut } from './evenOut'

const R = 3
const SIDE = 2 * R + 1
/** Above this many patches a level only refines the matches it was given */
const FULL_SEARCH_LIMIT = 90_000
/** Patches searched per level over all rounds, so big holes don't take forever */
const SEARCH_BUDGET = 150_000
/** Above this many it copies them without comparing pixels */
const REFINE_LIMIT = 1_200_000
/** Largest area, in pixels, for matching tones; it needs about 60 bytes for each */
const TONE_LIMIT = 4_000_000
/** Tone steps well above this are real edges, such as a missed bit of the object, and must not spread */
const TONE_STEP = 24
const MIN_LEVEL_SIDE = 24
const TEXTURE_RADIUS = 3
/** How strongly the two smallest levels are held to the colours around the hole */
const GUIDE_WEIGHT = 1
/** The last blend mostly takes the best match, which keeps texture sharp */
const FINAL_FOCUS = 8
/** Pixels outside the hole over which the fill fades into the photo */
export const FEATHER = R

export type InpaintProblem = 'empty' | 'little-source'

export class InpaintError extends Error {
  readonly problem: InpaintProblem
  constructor(problem: InpaintProblem) {
    super(problem)
    this.problem = problem
  }
}

export interface InpaintInput {
  /** RGBA, not premultiplied. Not changed */
  data: Uint8ClampedArray
  /** One byte per pixel; anything above 0 is filled */
  mask: Uint8Array
  width: number
  height: number
  seed?: number
  /** Does the two slowest loops in Rust, with the same result */
  engine?: Engine | null
  onProgress?: (fraction: number) => void
}

export interface InpaintResult {
  /** The whole picture with the hole filled and its edge blended */
  data: Uint8ClampedArray
  /** 1 where `data` may differ from the input */
  changed: Uint8Array
}

interface Level {
  w: number
  h: number
  /** Premultiplied RGB, then alpha or texture; masked pixels hold the current guess */
  img: Uint8ClampedArray
  mask: Uint8Array
  /** 1 where a whole patch around the pixel is known */
  valid: Uint8Array
}

/** Matches for the patches around the hole, on a grid covering just that area */
interface Field {
  x0: number
  y0: number
  w: number
  h: number
  /** 1 where the patch touches the hole */
  active: Uint8Array
  count: number
  sx: Int32Array
  sy: Int32Array
  cost: Float32Array
  /** Steps from the known area, 0 outside the hole */
  depth: Uint16Array
}

interface Random {
  (): number
  /** The engine takes over from here and hands it back */
  state: number
}

/** Small fast generator (mulberry32), so a removal always gives the same result */
function createRandom(seed: number): Random {
  const random = (() => {
    const a = random.state = (random.state + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }) as Random
  random.state = seed | 0
  return random
}

/** Marks every pixel within `radius` (in a square) of a marked one. */
export function dilate(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const rows = new Uint8Array(mask.length)
  const out = new Uint8Array(mask.length)
  for (let y = 0; y < h; y++) {
    let last = -Infinity
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) last = x
      if (x - last <= radius) rows[y * w + x] = 1
    }
    last = Infinity
    for (let x = w - 1; x >= 0; x--) {
      if (mask[y * w + x]) last = x
      if (last - x <= radius) rows[y * w + x] = 1
    }
  }
  const seen = new Int32Array(w).fill(-radius - 1)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (rows[y * w + x]) seen[x] = y
      if (y - seen[x] <= radius) out[y * w + x] = 1
    }
  }
  seen.fill(h + radius + 1)
  for (let y = h - 1; y >= 0; y--) {
    for (let x = 0; x < w; x++) {
      if (rows[y * w + x]) seen[x] = y
      if (seen[x] - y <= radius) out[y * w + x] = 1
    }
  }
  return out
}

function makeLevel(img: Uint8ClampedArray, mask: Uint8Array, w: number, h: number): Level {
  const valid = dilate(mask, w, h, R)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside = x >= R && y >= R && x < w - R && y < h - R
      valid[y * w + x] = inside && !valid[y * w + x] ? 1 : 0
    }
  }
  return { w, h, img, mask, valid }
}

/** Half-size copy averaged from known pixels only, so nothing of the object leaks out. */
function halve(level: Level): Level {
  const w = level.w >> 1
  const h = level.h >> 1
  const img = new Uint8ClampedArray(w * h * 4)
  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * 2 * level.w + x * 2
      let n = 0, r = 0, g = 0, b = 0, a = 0
      for (let k = 0; k < 4; k++) {
        const j = i + (k & 1) + (k >> 1) * level.w
        if (level.mask[j]) continue
        n++
        r += level.img[j * 4]
        g += level.img[j * 4 + 1]
        b += level.img[j * 4 + 2]
        a += level.img[j * 4 + 3]
      }
      const o = y * w + x
      if (n < 2) {
        mask[o] = 1
        continue
      }
      img[o * 4] = r / n
      img[o * 4 + 1] = g / n
      img[o * 4 + 2] = b / n
      img[o * 4 + 3] = a / n
    }
  }
  return makeLevel(img, mask, w, h)
}

function makeField(level: Level): Field | null {
  const { w, h, mask } = level
  let left = w, top = h, right = -1, bottom = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      bottom = y
    }
  }
  if (right < 0) return null
  // Patches stay inside the picture, so those for a pixel at its edge sit further in.
  const x0 = Math.max(R, Math.min(left - R, w - R - 1)), x1 = Math.min(w - R - 1, Math.max(right + R, R))
  const y0 = Math.max(R, Math.min(top - R, h - R - 1)), y1 = Math.min(h - R - 1, Math.max(bottom + R, R))
  const fw = x1 - x0 + 1, fh = y1 - y0 + 1
  const near = dilate(mask, w, h, R)
  const active = new Uint8Array(fw * fh)
  const depth = new Uint16Array(fw * fh)
  let count = 0
  for (let y = 0; y < fh; y++) {
    for (let x = 0; x < fw; x++) {
      const i = y * fw + x
      const p = (y + y0) * w + x + x0
      active[i] = near[p]
      count += near[p]
      if (mask[p]) depth[i] = 1 + Math.min(x > 0 ? depth[i - 1] : 65000, y > 0 ? depth[i - fw] : 65000)
    }
  }
  for (let y = fh - 1; y >= 0; y--) {
    for (let x = fw - 1; x >= 0; x--) {
      const i = y * fw + x
      if (depth[i]) depth[i] = Math.min(depth[i], 1 + Math.min(x < fw - 1 ? depth[i + 1] : 65000, y < fh - 1 ? depth[i + fw] : 65000))
    }
  }
  return { x0, y0, w: fw, h: fh, active, count, sx: new Int32Array(fw * fh), sy: new Int32Array(fw * fh), cost: new Float32Array(fw * fh), depth }
}

/** Squared difference of two patches; gives up once it exceeds `limit`. */
function patchCost(img: Uint8ClampedArray, w: number, ax: number, ay: number, bx: number, by: number, limit: number): number {
  let sum = 0
  let i = ((ay - R) * w + ax - R) * 4
  let j = ((by - R) * w + bx - R) * 4
  const next = (w - SIDE) * 4
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const r = img[i] - img[j], g = img[i + 1] - img[j + 1], b = img[i + 2] - img[j + 2]
      const a = img[i + 3] - img[j + 3]
      sum += r * r + g * g + b * b + a * a
      i += 4
      j += 4
    }
    if (sum >= limit) return sum
    i += next
    j += next
  }
  return sum
}

/** Price for a source whose colour is unlike a smooth blend of the hole's surroundings. */
function guideCost(img: Uint8ClampedArray, guide: Float32Array, target: number, source: number): number {
  let sum = 0
  for (let c = 0; c < 3; c++) sum += (img[source * 4 + c] - guide[target * 4 + c]) ** 2
  return sum * SIDE * SIDE * GUIDE_WEIGHT
}

function randomSource(level: Level, random: Random): number {
  for (let k = 0; k < 200; k++) {
    const i = Math.floor(random() * level.valid.length)
    if (level.valid[i]) return i
  }
  const from = Math.floor(random() * level.valid.length)
  const after = level.valid.indexOf(1, from)
  return after >= 0 ? after : level.valid.indexOf(1)
}

function measure(level: Level, field: Field, guide: Float32Array | null): void {
  for (let y = 0, i = 0; y < field.h; y++) {
    for (let x = 0; x < field.w; x++, i++) {
      if (field.active[i]) field.cost[i] = patchCost(level.img, level.w, x + field.x0, y + field.y0, field.sx[i], field.sy[i], Infinity)
      if (field.active[i] && guide) field.cost[i] += guideCost(level.img, guide, (y + field.y0) * level.w + x + field.x0, field.sy[i] * level.w + field.sx[i])
    }
  }
}

/** Finds better matches for the picture as it is now. */
function improve(level: Level, field: Field, bothWays: boolean, reach: number, random: Random, guide: Float32Array | null, engine: Engine | null): void {
  if (engine) {
    random.state = engine.matchPatches(level, guide, field, reach, bothWays, random.state)
    return
  }
  measure(level, field, guide)
  search(level, field, false, reach, random, guide)
  if (bothWays) search(level, field, true, reach, random, guide)
}

/** One PatchMatch pass: try the neighbours' matches, then random ones ever closer to the best. */
function search(level: Level, field: Field, reverse: boolean, reach: number, random: Random, guide: Float32Array | null): void {
  const { w, h, img, valid } = level
  const { sx, sy, cost, active } = field
  const step = reverse ? -1 : 1
  const total = field.w * field.h
  for (let k = 0; k < total; k++) {
    const i = reverse ? total - 1 - k : k
    if (!active[i]) continue
    const fx = i % field.w
    const fy = (i - fx) / field.w
    const x = fx + field.x0, y = fy + field.y0
    let bx = sx[i], by = sy[i], best = cost[i]
    const attempt = (cx: number, cy: number): void => {
      if (cx < R || cy < R || cx >= w - R || cy >= h - R || !valid[cy * w + cx] || (cx === bx && cy === by)) return
      const c = patchCost(img, w, x, y, cx, cy, best) + (guide ? guideCost(img, guide, y * w + x, cy * w + cx) : 0)
      if (c < best) {
        best = c
        bx = cx
        by = cy
      }
    }
    const px = fx - step, py = fy - step
    if (px >= 0 && px < field.w && active[i - step]) attempt(sx[i - step] + step, sy[i - step])
    if (py >= 0 && py < field.h && active[i - step * field.w]) attempt(sx[i - step * field.w], sy[i - step * field.w] + step)
    for (let r = reach; r >= 1; r >>= 1) {
      attempt(bx + Math.round((random() * 2 - 1) * r), by + Math.round((random() * 2 - 1) * r))
    }
    sx[i] = bx
    sy[i] = by
    cost[i] = best
  }
}

/** Typical cost of a good match; the scale on which matches are trusted. */
function costScale(field: Field): number {
  const stride = Math.max(1, Math.floor(field.count / 20_000))
  const sample: number[] = []
  for (let i = 0, n = 0; i < field.cost.length; i++) {
    if (field.active[i] && n++ % stride === 0) sample.push(field.cost[i])
  }
  const sorted = Float32Array.from(sample).sort()
  return Math.max(SIDE * SIDE, sorted[Math.floor(sorted.length * 0.75)])
}

interface Votes {
  x0: number
  y0: number
  w: number
  h: number
  rgba: Float32Array | Uint8ClampedArray
}

/** Blend the overlapping matches. `focus` above 1 trusts the best ones more, which is sharper. */
function vote(level: Level, field: Field, focus: number, equal: boolean, engine: Engine | null): Votes {
  const vw = field.w + 2 * R, vh = field.h + 2 * R
  const sum = new Float32Array(vw * vh * 4)
  const weight = new Float32Array(vw * vh)
  const k = equal ? 0 : -focus / (2 * costScale(field))
  const trust = new Float64Array(field.active.length)
  for (let i = 0; i < trust.length; i++) {
    if (field.active[i]) trust[i] = Math.exp(k * field.cost[i]) * Math.pow(1.3, -Math.min(field.depth[i], 60)) + 1e-12
  }
  if (engine) engine.addPatches(level, field, trust, sum, weight)
  else addPatches(level, field, trust, sum, weight)
  for (let i = 0; i < weight.length; i++) {
    if (!weight[i]) continue
    for (let c = 0; c < 4; c++) sum[i * 4 + c] /= weight[i]
  }
  return { x0: field.x0 - R, y0: field.y0 - R, w: vw, h: vh, rgba: sum }
}

/** Adds every matched patch, times its trust, to the pixels it covers. */
function addPatches({ img, w }: Level, field: Field, trusts: Float64Array, sum: Float32Array, weight: Float32Array): void {
  const vw = field.w + 2 * R
  for (let y = 0, i = 0; y < field.h; y++) {
    for (let x = 0; x < field.w; x++, i++) {
      if (!field.active[i]) continue
      const trust = trusts[i]
      let from = ((field.sy[i] - R) * w + field.sx[i] - R) * 4
      let to = y * vw + x
      for (let dy = 0; dy < SIDE; dy++) {
        for (let dx = 0; dx < SIDE; dx++) {
          const o = to * 4
          sum[o] += img[from] * trust
          sum[o + 1] += img[from + 1] * trust
          sum[o + 2] += img[from + 2] * trust
          sum[o + 3] += img[from + 3] * trust
          weight[to] += trust
          from += 4
          to++
        }
        from += (w - SIDE) * 4
        to += vw - SIDE
      }
    }
  }
}

/** Take each pixel from one match only. Used where blending would need too much memory. */
function copyMatches(level: Level, field: Field): Votes {
  const vw = field.w + 2 * R, vh = field.h + 2 * R
  const rgba = new Uint8ClampedArray(vw * vh * 4)
  for (let y = 0; y < vh; y++) {
    for (let x = 0; x < vw; x++) {
      const fx = Math.max(0, Math.min(field.w - 1, x - R)), fy = Math.max(0, Math.min(field.h - 1, y - R))
      const i = fy * field.w + fx
      if (!field.active[i]) continue
      const from = ((field.sy[i] + y - R - fy) * level.w + field.sx[i] + x - R - fx) * 4
      for (let c = 0; c < 4; c++) rgba[(y * vw + x) * 4 + c] = level.img[from + c]
    }
  }
  return { x0: field.x0 - R, y0: field.y0 - R, w: vw, h: vh, rgba }
}

function fillFrom(level: Level, votes: Votes): void {
  for (let y = 0; y < votes.h; y++) {
    for (let x = 0; x < votes.w; x++) {
      const p = (y + votes.y0) * level.w + x + votes.x0
      if (!level.mask[p]) continue
      const v = (y * votes.w + x) * 4
      for (let c = 0; c < 4; c++) level.img[p * 4 + c] = votes.rgba[v + c]
    }
  }
}

/** The picture with the hole as a smooth blend of the colours around it. */
function blendInwards(level: Level): Float32Array {
  const { w, h, img, mask } = level
  const blend = Float32Array.from(img)
  const start = [0, 0, 0, 0]
  let known = 0
  for (let p = 0; p < mask.length; p++) {
    if (mask[p]) continue
    known++
    for (let c = 0; c < 4; c++) start[c] += img[p * 4 + c]
  }
  for (let p = 0; p < mask.length; p++) {
    if (mask[p]) for (let c = 0; c < 4; c++) blend[p * 4 + c] = start[c] / known
  }
  for (let round = 0; round < 300; round++) {
    for (let p = 0; p < mask.length; p++) {
      if (!mask[p]) continue
      const x = p % w
      const left = x > 0 ? p - 1 : p, right = x < w - 1 ? p + 1 : p
      const up = p >= w ? p - w : p, down = p < w * (h - 1) ? p + w : p
      for (let c = 0; c < 4; c++) {
        blend[p * 4 + c] = (blend[left * 4 + c] + blend[right * 4 + c] + blend[up * 4 + c] + blend[down * 4 + c]) / 4
      }
    }
  }
  return blend
}

/** Start from the matches of the level below, at twice the size. */
function inherit(field: Field, level: Level, below: Field, random: Random): void {
  for (let y = 0, i = 0; y < field.h; y++) {
    for (let x = 0; x < field.w; x++, i++) {
      if (!field.active[i]) continue
      const px = x + field.x0, py = y + field.y0
      const bx = Math.max(0, Math.min(below.w - 1, (px >> 1) - below.x0))
      const by = Math.max(0, Math.min(below.h - 1, (py >> 1) - below.y0))
      const b = by * below.w + bx
      let source = -1
      if (below.active[b]) {
        const cx = Math.max(R, Math.min(level.w - R - 1, below.sx[b] * 2 + (px & 1)))
        const cy = Math.max(R, Math.min(level.h - R - 1, below.sy[b] * 2 + (py & 1)))
        if (level.valid[cy * level.w + cx]) source = cy * level.w + cx
      }
      if (source < 0) source = randomSource(level, random)
      field.sx[i] = source % level.w
      field.sy[i] = Math.floor(source / level.w)
    }
  }
}

function premultiply(data: Uint8ClampedArray): { img: Uint8ClampedArray; alpha: boolean } {
  const img = new Uint8ClampedArray(data)
  let alpha = false
  for (let i = 0; i < img.length; i += 4) {
    const a = img[i + 3]
    if (a === 255) continue
    alpha = true
    for (let c = 0; c < 3; c++) img[i + c] = (img[i + c] * a) / 255
  }
  return { img, alpha }
}

/**
 * Opaque photos have no use for the alpha channel, so it holds how busy each
 * area is. Shrinking turns stripes or foliage into flat colour; this stops them
 * being mistaken for a plain wall of the same shade (Newson et al. 2014).
 */
function describeTexture(img: Uint8ClampedArray, mask: Uint8Array, w: number, h: number): void {
  const detail = new Uint8Array(mask.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (mask[p]) continue
      let sum = 0
      for (const q of [x + 1 < w ? p + 1 : p, y + 1 < h ? p + w : p]) {
        if (!mask[q]) sum += Math.abs(img[p * 4] - img[q * 4]) + Math.abs(img[p * 4 + 1] - img[q * 4 + 1]) + Math.abs(img[p * 4 + 2] - img[q * 4 + 2])
      }
      detail[p] = Math.min(255, sum)
    }
  }
  const smooth = averageKnown(detail, mask, w, h, TEXTURE_RADIUS)
  for (let p = 0; p < smooth.length; p++) img[p * 4 + 3] = smooth[p]
}

/** Box average that skips masked pixels. */
function averageKnown(values: Uint8Array, mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const out = new Uint8Array(values.length)
  const sums = new Int32Array(w)
  const counts = new Int32Array(w)
  const addRow = (y: number, sign: number): void => {
    if (y < 0 || y >= h) return
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) continue
      sums[x] += sign * values[y * w + x]
      counts[x] += sign
    }
  }
  for (let y = 0; y < radius; y++) addRow(y, 1)
  for (let y = 0; y < h; y++) {
    addRow(y + radius, 1)
    addRow(y - radius - 1, -1)
    let sum = 0, n = 0
    for (let x = -radius; x < w; x++) {
      if (x + radius < w) {
        sum += sums[x + radius]
        n += counts[x + radius]
      }
      if (x - radius - 1 >= 0) {
        sum -= sums[x - radius - 1]
        n -= counts[x - radius - 1]
      }
      if (x >= 0 && n) out[y * w + x] = sum / n
    }
  }
  return out
}

function count(flags: Uint8Array): number {
  let n = 0
  for (let i = 0; i < flags.length; i++) if (flags[i]) n++
  return n
}

export function inpaint({ data, mask, width, height, seed = 1, engine = null, onProgress }: InpaintInput): InpaintResult {
  const { img, alpha } = premultiply(data)
  if (!alpha) describeTexture(img, mask, width, height)
  const levels = [makeLevel(img, mask, width, height)]
  const missing = count(mask)
  if (!missing) throw new InpaintError('empty')
  if (count(levels[0].valid) < Math.max(30, missing * 0.05)) throw new InpaintError('little-source')

  for (;;) {
    const last = levels[levels.length - 1]
    if (Math.min(last.w, last.h) < MIN_LEVEL_SIDE * 2) break
    const field = makeField(last)
    if (!field || field.depth.every((d) => d <= R)) break
    const next = halve(last)
    // A smaller level is only useful while there is something left to copy from.
    if (count(next.valid) < 30) break
    levels.push(next)
  }

  const random = createRandom(seed)
  let field: Field | null = null
  let votes: Votes | null = null
  for (let n = levels.length - 1; n >= 0; n--) {
    const level = levels[n]
    const current = makeField(level)
    // Thin holes can vanish when halved; the next level then starts afresh.
    if (!current) continue
    let guide: Float32Array | null = null
    if (field) {
      inherit(current, level, field, random)
      if (current.count <= REFINE_LIMIT) fillFrom(level, vote(level, current, 1, true, engine))
      if (n === levels.length - 2) guide = blendInwards(level)
    } else {
      guide = blendInwards(level)
      level.img.set(guide)
      for (let i = 0; i < current.active.length; i++) {
        if (!current.active[i]) continue
        const source = randomSource(level, random)
        current.sx[i] = source % level.w
        current.sy[i] = Math.floor(source / level.w)
      }
    }
    const full = current.count <= FULL_SEARCH_LIMIT
    const rounds = full ? (n === levels.length - 1 ? 12 : Math.max(2, Math.min(6, Math.round(SEARCH_BUDGET / current.count)))) : current.count <= REFINE_LIMIT ? 1 : 0
    const reach = full ? Math.max(level.w, level.h) >> 1 : 1
    for (let round = 0; round < rounds; round++) {
      improve(level, current, full, reach, random, guide, engine)
      votes = vote(level, current, round === rounds - 1 && n === 0 ? FINAL_FOCUS : 1, false, engine)
      fillFrom(level, votes)
      onProgress?.((levels.length - 1 - n + (round + 1) / rounds) / levels.length)
    }
    if (!rounds) {
      votes = copyMatches(level, current)
      fillFrom(level, votes)
    }
    field = current
  }
  if (!alpha && votes!.w * votes!.h <= TONE_LIMIT) matchTones(levels[0], field!, votes!)
  return finish(data, mask, width, height, img, votes!, alpha)
}

/** Passes small differences on and ignores big ones. */
const smallStep = (d: number): number => d / (1 + (d / TONE_STEP) ** 4)

/** Correct the fill so its local contrast is that of the sources it came from. */
function matchTones(level: Level, field: Field, votes: Votes): void {
  const { img, w } = level
  // One spare pixel on each side, as the correction needs a fixed edge.
  const gw = votes.w + 2, gh = votes.h + 2
  const inside = new Uint8Array(gw * gh)
  for (let y = 0; y < votes.h; y++) {
    for (let x = 0; x < votes.w; x++) inside[(y + 1) * gw + x + 1] = level.mask[(y + votes.y0) * w + x + votes.x0]
  }
  const size = gw * gh
  const dx = new Float32Array(size * 3), dy = new Float32Array(size * 3)
  const wx = new Float32Array(size), wy = new Float32Array(size)
  const scale = -FINAL_FOCUS / (2 * costScale(field))
  for (let y = 0, i = 0; y < field.h; y++) {
    for (let x = 0; x < field.w; x++, i++) {
      if (!field.active[i]) continue
      const trust = Math.exp(scale * field.cost[i]) + 1e-12
      for (let py = 0; py < SIDE; py++) {
        let from = ((field.sy[i] - R + py) * w + field.sx[i] - R) * 4
        let to = (y + py + 1) * gw + x + 1
        for (let px = 0; px < SIDE; px++, from += 4, to++) {
          const o = to * 3
          if (px < SIDE - 1) {
            wx[to] += trust
            dx[o] += (img[from + 4] - img[from]) * trust
            dx[o + 1] += (img[from + 5] - img[from + 1]) * trust
            dx[o + 2] += (img[from + 6] - img[from + 2]) * trust
          }
          if (py < SIDE - 1) {
            const under = from + w * 4
            wy[to] += trust
            dy[o] += (img[under] - img[from]) * trust
            dy[o + 1] += (img[under + 1] - img[from + 1]) * trust
            dy[o + 2] += (img[under + 2] - img[from + 2]) * trust
          }
        }
      }
    }
  }
  for (let c = 0; c < 3; c++) {
    const values = new Float32Array(size)
    for (let y = 0; y < votes.h; y++) {
      for (let x = 0; x < votes.w; x++) {
        const o = (y + 1) * gw + x + 1
        const filled = votes.rgba[(y * votes.w + x) * 4 + c]
        const actual = img[((y + votes.y0) * w + x + votes.x0) * 4 + c]
        values[o] = inside[o] ? filled : filled + smallStep(actual - filled)
      }
    }
    const right = new Float32Array(size), down = new Float32Array(size)
    for (let i = 0; i < size; i++) {
      // Where no patch covers both pixels, keep the difference that is there.
      const x = values[i + 1] - values[i], y = values[i + gw] - values[i]
      right[i] = x + (wx[i] ? smallStep(dx[i * 3 + c] / wx[i] - x) : 0)
      down[i] = y + (wy[i] ? smallStep(dy[i * 3 + c] / wy[i] - y) : 0)
    }
    const correction = evenOut(values, right, down, inside, gw, gh)
    for (let y = 0; y < votes.h; y++) {
      for (let x = 0; x < votes.w; x++) votes.rgba[(y * votes.w + x) * 4 + c] += correction[(y + 1) * gw + x + 1]
    }
  }
}

/** Fade from the photo to the fill just outside the hole, and undo the premultiplying. */
function finish(data: Uint8ClampedArray, mask: Uint8Array, w: number, h: number, img: Uint8ClampedArray, votes: Votes, alpha: boolean): InpaintResult {
  const out = new Uint8ClampedArray(data)
  const changed = new Uint8Array(mask.length)
  let area = mask
  for (let ring = 0; ring <= FEATHER; ring++) {
    const next = ring < FEATHER ? dilate(area, w, h, 1) : area
    const mix = ring === 0 ? 1 : 1 - ring / (FEATHER + 1)
    for (let y = 0; y < votes.h; y++) {
      for (let x = 0; x < votes.w; x++) {
        const p = (y + votes.y0) * w + x + votes.x0
        if (!area[p] || changed[p]) continue
        changed[p] = 1
        const v = (y * votes.w + x) * 4
        const o = p * 4
        const a = alpha ? img[o + 3] * (1 - mix) + votes.rgba[v + 3] * mix : 255
        for (let c = 0; c < 3; c++) {
          const value = img[o + c] * (1 - mix) + votes.rgba[v + c] * mix
          out[o + c] = alpha ? (a > 0 ? (value * 255) / a : 0) : value
        }
        out[o + 3] = a
      }
    }
    area = next
  }
  return { data: out, changed }
}
