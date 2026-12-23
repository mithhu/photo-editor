/**
 * Face aging and de-aging using MediaPipe face mesh landmarks (468 points)
 * combined with canvas pixel manipulation.
 *
 * Aging effects: face shape warping, wrinkles (placed by ageLines.ts), deeper
 * lines and pores, duller and uneven skin, and hair greying.
 *
 * De-aging effects: skin smoothing, eye enlargement, tighter jawline,
 * and color boost.
 */

import type { FaceKeypoint, AgeTransformSettings } from '../types'
import { findCreases, type Crease } from './ageLines'
import { createSkinMask, smoothingFor } from './beautyFilters'
import { blurCanvas, boxBlur } from './blur'
import { tunedRadius, type EffectScale } from './effectScale'
import { FACE_REGIONS } from './faceMesh'
import { computeFaceEllipse } from './faceReshape'
import { findHair, hairAt, type HairMask } from './hairMask'
import { warpPixels } from './warp'

/** Years older from which hair turns grey */
const FIRST_GREY_HAIR = 8

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function dist(a: FaceKeypoint, b: FaceKeypoint): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
}

/** Edges as soft as if they had been drawn on the reduced photo and enlarged */
function softenAt(canvas: HTMLCanvasElement, unit: number): HTMLCanvasElement | OffscreenCanvas {
  return unit > 1 ? blurCanvas(canvas, unit * 0.5) : canvas
}

/* ── Skin mask helpers ─────────────────────────────────────────────── */

function buildSkinMask(
  w: number,
  h: number,
  keypoints: FaceKeypoint[],
  unit: number
): Float32Array {
  const mask = new Float32Array(w * h)

  const off = document.createElement('canvas')
  off.width = w
  off.height = h
  const oCtx = off.getContext('2d')!
  oCtx.clearRect(0, 0, w, h)

  // Fill face oval
  const ovalPts = FACE_REGIONS.faceOval.map(i => keypoints[i]).filter(Boolean)
  if (ovalPts.length < 4) return mask
  oCtx.beginPath()
  oCtx.moveTo(ovalPts[0].x, ovalPts[0].y)
  for (let i = 1; i < ovalPts.length; i++) oCtx.lineTo(ovalPts[i].x, ovalPts[i].y)
  oCtx.closePath()
  oCtx.fillStyle = '#fff'
  oCtx.fill()

  // Cut out eyes and inner lips so we don't texture them
  oCtx.globalCompositeOperation = 'destination-out'
  for (const region of [FACE_REGIONS.leftEye, FACE_REGIONS.rightEye, FACE_REGIONS.innerLips]) {
    const pts = region.map(i => keypoints[i]).filter(Boolean)
    if (pts.length < 3) continue
    oCtx.beginPath()
    oCtx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) oCtx.lineTo(pts[i].x, pts[i].y)
    oCtx.closePath()
    oCtx.fill()
  }

  const softCtx = softenAt(off, unit).getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  const oData = softCtx.getImageData(0, 0, w, h).data
  for (let i = 0; i < w * h; i++) mask[i] = oData[i * 4 + 3] / 255
  return mask
}

/* ── Aging: displacement field ─────────────────────────────────────── */

function buildAgingDisplacement(
  dispXY: Float32Array,
  w: number,
  h: number,
  keypoints: FaceKeypoint[],
  strength: number,
  bx0: number,
  by0: number,
  bw: number
): void {
  const ellipse = computeFaceEllipse(keypoints)
  if (!ellipse) return
  const { cx, cy, rx, ry } = ellipse

  // A) Widen jawline (sagging)
  const jawPts = FACE_REGIONS.jawline.map(i => keypoints[i]).filter(Boolean)
  if (jawPts.length > 4) {
    const pushOut = strength * 0.09
    const sagDown = strength * 0.05
    const padX = rx * 1.3
    const padY = ry * 0.6
    const regionCy = cy + ry * 0.3

    const minX = Math.max(0, Math.floor(cx - padX))
    const maxX = Math.min(w - 1, Math.ceil(cx + padX))
    const minY = Math.max(0, Math.floor(regionCy - padY))
    const maxY = Math.min(h - 1, Math.ceil(regionCy + padY * 1.5))

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / padX
        const ny = (y - regionCy) / padY
        const ellDist = nx * nx + ny * ny
        if (ellDist >= 1) continue

        const edgeFade = 1 - ellDist
        const wt = edgeFade * edgeFade * (3 - 2 * edgeFade)

        // Push outward from center (widen)
        const dx = (x - cx) * pushOut * wt
        // Pull downward (sag)
        const dy = Math.max(0, y - cy) * sagDown * wt

        const idx = ((y - by0) * bw + (x - bx0)) * 2
        if (idx >= 0 && idx + 1 < dispXY.length) {
          dispXY[idx] += dx
          dispXY[idx + 1] += dy
        }
      }
    }
  }

  // B) Thin lips slightly
  const lipPts = FACE_REGIONS.lips.map(i => keypoints[i]).filter(Boolean)
  if (lipPts.length > 4) {
    let lipCx = 0, lipCy = 0
    lipPts.forEach(p => { lipCx += p.x; lipCy += p.y })
    lipCx /= lipPts.length
    lipCy /= lipPts.length

    let lipRx = 0, lipRy = 0
    lipPts.forEach(p => {
      lipRx = Math.max(lipRx, Math.abs(p.x - lipCx))
      lipRy = Math.max(lipRy, Math.abs(p.y - lipCy))
    })

    const thinStrength = strength * 0.12
    const padLX = lipRx * 1.4
    const padLY = lipRy * 2.0

    const minX = Math.max(0, Math.floor(lipCx - padLX))
    const maxX = Math.min(w - 1, Math.ceil(lipCx + padLX))
    const minY = Math.max(0, Math.floor(lipCy - padLY))
    const maxY = Math.min(h - 1, Math.ceil(lipCy + padLY))

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - lipCx) / padLX
        const ny = (y - lipCy) / padLY
        const ellDist = nx * nx + ny * ny
        if (ellDist >= 1) continue

        const edgeFade = 1 - ellDist
        const wt = edgeFade * edgeFade * (3 - 2 * edgeFade)

        // Pull upper lip down and lower lip up (toward center)
        const dy = -(y - lipCy) * thinStrength * wt

        const idx = ((y - by0) * bw + (x - bx0)) * 2
        if (idx >= 0 && idx + 1 < dispXY.length) {
          dispXY[idx + 1] += dy
        }
      }
    }
  }
}

/* ── Aging: wrinkles ──────────────────────────────────────────── */

function computeFaceFrontalityFactor(keypoints: FaceKeypoint[]): number {
  // Estimate how frontal the face is by comparing nose tip x to the midpoint between eye centers.
  // Returns 1.0 for perfectly frontal, approaching 0 for strongly turned faces.
  const noseTip = keypoints[1]
  const leftEyePts = FACE_REGIONS.leftEye.map(i => keypoints[i]).filter(Boolean)
  const rightEyePts = FACE_REGIONS.rightEye.map(i => keypoints[i]).filter(Boolean)
  if (!noseTip || leftEyePts.length < 4 || rightEyePts.length < 4) return 1

  const leftEyeCx = leftEyePts.reduce((s, p) => s + p.x, 0) / leftEyePts.length
  const rightEyeCx = rightEyePts.reduce((s, p) => s + p.x, 0) / rightEyePts.length
  const eyeMidX = (leftEyeCx + rightEyeCx) / 2
  const eyeSpan = Math.abs(rightEyeCx - leftEyeCx)
  if (eyeSpan < 1) return 1

  const turnRatio = Math.abs(noseTip.x - eyeMidX) / (eyeSpan * 0.5)
  return clamp(1 - turnRatio, 0, 1)
}

/** The wrinkles as soft lines; the alpha of a pixel says how deep it is */
function drawCreases(creases: Crease[], w: number, h: number, frontality: number, softness: number, shift: { x: number; y: number }): Uint8ClampedArray {
  const lines = document.createElement('canvas')
  lines.width = w
  lines.height = h
  const ctx = lines.getContext('2d')!
  ctx.lineCap = 'butt'
  ctx.translate(shift.x, shift.y)
  for (const { points, width, depth } of creases) {
    for (let i = 1; i < points.length; i++) {
      const fade = Math.sin((Math.PI * (i - 0.5)) / (points.length - 1))
      ctx.strokeStyle = `rgba(0,0,0,${depth * frontality * fade})`
      ctx.lineWidth = Math.max(0.5, width * (0.4 + 0.6 * fade))
      ctx.beginPath()
      ctx.moveTo(points[i - 1].x, points[i - 1].y)
      ctx.lineTo(points[i].x, points[i].y)
      ctx.stroke()
    }
  }
  const soft = blurCanvas(lines, softness).getContext('2d') as OffscreenCanvasRenderingContext2D
  return soft.getImageData(0, 0, w, h).data
}

/* ── Aging: skin ───────────────────────────────────────────────────── */

/** The same value from -1 to 1 for the same spot every time, so the skin does not change between the preview and the file */
function spotNoise(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1
}

/** Smooth random values from -1 to 1 with grains of `size` pixels. */
function createNoise(width: number, height: number, size: number): (x: number, y: number) => number {
  const columns = Math.ceil(width / size) + 2
  const grid = Float32Array.from({ length: columns * (Math.ceil(height / size) + 2) }, (_, i) => spotNoise(i % columns, Math.floor(i / columns)))
  return (x, y) => {
    const gx = x / size, gy = y / size
    const x0 = Math.floor(gx), y0 = Math.floor(gy)
    const tx = gx - x0, ty = gy - y0
    const i = y0 * columns + x0
    const top = grid[i] * (1 - tx) + grid[i + 1] * tx
    const bottom = grid[i + columns] * (1 - tx) + grid[i + columns + 1] * tx
    return top * (1 - ty) + bottom * ty
  }
}

/** Wrinkles, deeper versions of the lines the person already has, and duller, uneven skin */
function applyOldSkin(imageData: ImageData, skinMask: Float32Array, keypoints: FaceKeypoint[], strength: number): void {
  const { data, width, height } = imageData
  const faceWidth = dist(keypoints[234], keypoints[454])
  const eyes = dist(keypoints[33], keypoints[263]) || 1
  // Wrinkles on the far side of a turned face are foreshortened, and look pasted on when they are strong
  const frontality = Math.max(0.35, computeFaceFrontalityFactor(keypoints))
  const isBare = ({ x, y }: { x: number; y: number }): boolean => (skinMask[Math.round(y) * width + Math.round(x)] ?? 0) > 0.9
  const creases = findCreases(keypoints, strength).map((crease) => {
    if (!crease.forehead) return crease
    // A line along the edge of a fringe looks like a mistake
    const covered = crease.points.filter((point) => !isBare(point) || !isBare({ x: point.x, y: point.y - faceWidth * 0.05 })).length
    return { ...crease, depth: crease.depth * Math.max(0, 1 - (2.5 * covered) / crease.points.length) }
  })
  const soft = Math.max(0.5, faceWidth * 0.0075)
  const dark = drawCreases(creases, width, height, frontality, soft, { x: 0, y: 0 })
  // Skin bulges next to a wrinkle and catches the light there
  const ridge = faceWidth * 0.024
  const light = drawCreases(creases, width, height, frontality, soft * 1.5, {
    x: (-(keypoints[263].y - keypoints[33].y) / eyes) * ridge,
    y: ((keypoints[263].x - keypoints[33].x) / eyes) * ridge,
  })
  const smooth = new Uint8ClampedArray(data)
  boxBlur(smooth, width, height, Math.max(1, Math.round(faceWidth * 0.018)))
  const pores = createNoise(width, height, Math.max(1, faceWidth * 0.006))
  const patches = createNoise(width, height, Math.max(2, faceWidth * 0.05))

  for (let p = 0; p < skinMask.length; p++) {
    const m = skinMask[p]
    if (!m) continue
    const i = p * 4
    const x = p % width, y = Math.floor(p / width)
    const detail = 0.299 * (data[i] - smooth[i]) + 0.587 * (data[i + 1] - smooth[i + 1]) + 0.114 * (data[i + 2] - smooth[i + 2])
    // Lines and pores get deeper; highlights and hard edges stay as they are
    const deepened = clamp(detail, -20, 5) * 0.8 * strength
    const uneven = (pores(x, y) * 2 + patches(x, y) * 6) * strength
    const shade = 1 - (dark[i + 3] / 255) * 0.7 * strength + (light[i + 3] / 255) * 0.14 * strength
    const r = data[i] * shade + deepened + uneven
    const g = data[i + 1] * (shade - (1 - shade) * 0.12) + deepened + uneven * 1.2
    const b = data[i + 2] * (shade - (1 - shade) * 0.18) + deepened + uneven * 1.1
    // Older skin is a little paler and more yellow
    const grey = 0.299 * r + 0.587 * g + 0.114 * b
    const dull = 0.22 * strength
    data[i] = Math.round(data[i] + (r + (grey - r) * dull - 3 * strength - data[i]) * m)
    data[i + 1] = Math.round(data[i + 1] + (g + (grey - g) * dull - 2 * strength - data[i + 1]) * m)
    data[i + 2] = Math.round(data[i + 2] + (b + (grey - b) * dull - 6 * strength - data[i + 2]) * m)
  }
}

/* ── Aging: hair greying ───────────────────────────────────────────── */

function applyHairGrey(
  imageData: ImageData,
  hair: HairMask,
  strength: number
): void {
  if (strength <= 0) return
  const { data, width, height } = imageData

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const blend = hairAt(hair, (x + 0.5) / width, (y + 0.5) / height) * strength * 0.85
      if (blend < 0.004) continue
      const idx = (y * width + x) * 4
      const grey = (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) * 1.1 + 12
      for (let c = 0; c < 3; c++) data[idx + c] = Math.round(data[idx + c] + (grey - data[idx + c]) * blend)
    }
  }
}

/* ── De-aging: skin smoothing (box blur masked to skin) ────────────── */

function applySkinSmooth(
  imageData: ImageData,
  skinMask: Float32Array,
  strength: number,
  unit: number
): void {
  const { data, width, height } = imageData
  const radius = tunedRadius(clamp(Math.round(2 + strength), 2, 4), unit)
  const brighten = clamp(strength * 8, 0, 15)
  const smooth = new Uint8ClampedArray(data)
  boxBlur(smooth, width, height, radius)

  for (let p = 0; p < skinMask.length; p++) {
    if (!skinMask[p]) continue
    const i = p * 4
    const change = 0.299 * (smooth[i] - data[i]) + 0.587 * (smooth[i + 1] - data[i + 1]) + 0.114 * (smooth[i + 2] - data[i + 2])
    const amount = smoothingFor(change)
    for (let c = i; c < i + 3; c++) data[c] = Math.round(data[c] + ((smooth[c] - data[c]) * amount + brighten) * skinMask[p])
  }
}

/* ── Eye size via displacement: larger when younger, smaller when older ────────────────────── */

function buildEyeResize(
  dispXY: Float32Array,
  w: number,
  h: number,
  keypoints: FaceKeypoint[],
  strength: number,
  bx0: number,
  by0: number,
  bw: number
): void {
  const scale = strength * 0.1

  for (const eyeRegion of [FACE_REGIONS.leftEye, FACE_REGIONS.rightEye]) {
    const pts = eyeRegion.map(i => keypoints[i]).filter(Boolean)
    if (pts.length < 4) continue

    let ecx = 0, ecy = 0
    pts.forEach(p => { ecx += p.x; ecy += p.y })
    ecx /= pts.length
    ecy /= pts.length

    let maxDist = 0
    pts.forEach(p => {
      const d = Math.sqrt((p.x - ecx) ** 2 + (p.y - ecy) ** 2)
      if (d > maxDist) maxDist = d
    })

    const radius = maxDist * 2.5
    const minX = Math.max(0, Math.floor(ecx - radius))
    const maxX = Math.min(w - 1, Math.ceil(ecx + radius))
    const minY = Math.max(0, Math.floor(ecy - radius))
    const maxY = Math.min(h - 1, Math.ceil(ecy + radius))

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.sqrt((x - ecx) ** 2 + (y - ecy) ** 2)
        if (d >= radius) continue
        const t = d / radius
        const s = 1 - t
        const wt = s * s * (3 - 2 * s) * scale
        if (Math.abs(wt) <= 0.001) continue

        const idx = ((y - by0) * bw + (x - bx0)) * 2
        if (idx >= 0 && idx + 1 < dispXY.length) {
          dispXY[idx] += (x - ecx) * wt
          dispXY[idx + 1] += (y - ecy) * wt
        }
      }
    }
  }
}

/* ── De-aging: tighter jawline displacement ────────────────────────── */

function buildTighterJawline(
  dispXY: Float32Array,
  w: number,
  h: number,
  keypoints: FaceKeypoint[],
  strength: number,
  bx0: number,
  by0: number,
  bw: number
): void {
  const ellipse = computeFaceEllipse(keypoints)
  if (!ellipse) return

  const { cx, cy, rx, ry } = ellipse
  const pushIn = strength * 0.04

  const padX = rx * 1.2
  const padY = ry * 0.5
  const regionCy = cy + ry * 0.4

  const minX = Math.max(0, Math.floor(cx - padX))
  const maxX = Math.min(w - 1, Math.ceil(cx + padX))
  const minY = Math.max(0, Math.floor(regionCy - padY))
  const maxY = Math.min(h - 1, Math.ceil(regionCy + padY * 1.5))

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const nx = (x - cx) / padX
      const ny = (y - regionCy) / padY
      const ellDist = nx * nx + ny * ny
      if (ellDist >= 1) continue

      const edgeFade = 1 - ellDist
      const wt = edgeFade * edgeFade * (3 - 2 * edgeFade)

      // Push inward toward center
      const dx = -(x - cx) * pushIn * wt

      const idx = ((y - by0) * bw + (x - bx0)) * 2
      if (idx >= 0 && idx + 1 < dispXY.length) {
        dispXY[idx] += dx
      }
    }
  }
}

/* ── De-aging: color boost ─────────────────────────────────────────── */

function applyColorBoost(
  imageData: ImageData,
  skinMask: Float32Array,
  strength: number
): void {
  const { data, width, height } = imageData
  const satBoost = clamp(strength * 0.08, 0, 0.2)
  const warmth = clamp(strength * 3, 0, 8)

  for (let i = 0; i < width * height; i++) {
    if (!skinMask[i]) continue

    const idx = i * 4
    let r = data[idx]
    let g = data[idx + 1]
    let b = data[idx + 2]

    // Increase saturation
    const gray = 0.299 * r + 0.587 * g + 0.114 * b
    r = clamp(r + (r - gray) * satBoost + warmth, 0, 255)
    g = clamp(g + (g - gray) * satBoost + warmth * 0.4, 0, 255)
    b = clamp(b + (b - gray) * satBoost, 0, 255)

    const m = skinMask[i]
    data[idx] = Math.round(data[idx] + (r - data[idx]) * m)
    data[idx + 1] = Math.round(data[idx + 1] + (g - data[idx + 1]) * m)
    data[idx + 2] = Math.round(data[idx + 2] + (b - data[idx + 2]) * m)
  }
}

function keepOffHair(mask: Float32Array, hair: HairMask, width: number, height: number): void {
  for (let p = 0; p < mask.length; p++) {
    if (mask[p]) mask[p] *= 1 - hairAt(hair, ((p % width) + 0.5) / width, (Math.floor(p / width) + 0.5) / height)
  }
}

/* ── Main entry point ──────────────────────────────────────────────── */

export function applyAgeTransform(
  canvas: HTMLCanvasElement,
  keypoints: FaceKeypoint[],
  settings: AgeTransformSettings,
  scale: EffectScale
): HTMLCanvasElement | null {
  if (settings.offset === 0) return null

  const { width, height } = canvas
  if (width < 2 || height < 2 || keypoints.length < 400) return null

  const ageStrength = (settings.offset / 40) * (settings.intensity / 100)
  const absStrength = Math.abs(ageStrength)
  if (absStrength < 0.001) return null

  const srcCtx = canvas.getContext('2d')
  if (!srcCtx) return null

  const work = document.createElement('canvas')
  work.width = width
  work.height = height
  const wCtx = work.getContext('2d')!
  wCtx.drawImage(canvas, 0, 0)

  const ellipse = computeFaceEllipse(keypoints)
  if (!ellipse) return null

  // Compute bounding box with padding
  const pad = 1.6
  const bx0 = Math.max(0, Math.floor(ellipse.cx - ellipse.rx * pad))
  const bx1 = Math.min(width - 1, Math.ceil(ellipse.cx + ellipse.rx * pad))
  const by0 = Math.max(0, Math.floor(ellipse.cy - ellipse.ry * pad))
  const by1 = Math.min(height - 1, Math.ceil(ellipse.cy + ellipse.ry * pad))
  const bw = bx1 - bx0 + 1
  const bh = by1 - by0 + 1

  if (bw < 4 || bh < 4) return null

  const dispXY = new Float32Array(bw * bh * 2)
  const isAging = settings.offset > 0

  if (isAging) {
    // Aging pipeline
    buildAgingDisplacement(dispXY, width, height, keypoints, absStrength, bx0, by0, bw)
    buildEyeResize(dispXY, width, height, keypoints, -0.6 * absStrength, bx0, by0, bw)
  } else {
    // De-aging pipeline
    buildEyeResize(dispXY, width, height, keypoints, absStrength, bx0, by0, bw)
    buildTighterJawline(dispXY, width, height, keypoints, absStrength, bx0, by0, bw)
  }

  // Apply displacement field via bilinear sampling
  const srcImageData = wCtx.getImageData(0, 0, width, height)
  const dstImageData = new ImageData(new Uint8ClampedArray(srcImageData.data), width, height)
  if (warpPixels(srcImageData.data, dstImageData.data, width, height, { x: bx0, y: by0, width: bw, height: bh, offsets: dispXY })) {
    wCtx.putImageData(dstImageData, 0, 0)
  }

  if (isAging) {
    const texData = wCtx.getImageData(0, 0, width, height)
    const skinMask = buildSkinMask(width, height, keypoints, scale.unit)
    const hair = findHair(texData.data, width, height, keypoints, ellipse)
    // Wrinkles belong under a fringe, not on it
    if (hair) keepOffHair(skinMask, hair, width, height)
    applyOldSkin(texData, skinMask, keypoints, absStrength)
    if (hair) applyHairGrey(texData, hair, clamp((settings.offset - FIRST_GREY_HAIR) / 24, 0, 1) * (settings.intensity / 100))
    wCtx.putImageData(texData, 0, 0)
  } else {
    // De-aging: smooth skin, boost color
    const smoothData = wCtx.getImageData(0, 0, width, height)
    const skinMask = createSkinMask(smoothData, keypoints, scale) ?? new Float32Array(width * height)
    const hair = findHair(smoothData.data, width, height, keypoints, ellipse)
    if (hair) keepOffHair(skinMask, hair, width, height)
    applySkinSmooth(smoothData, skinMask, absStrength, scale.unit)
    applyColorBoost(smoothData, skinMask, absStrength)
    wCtx.putImageData(smoothData, 0, 0)
  }

  return work
}
