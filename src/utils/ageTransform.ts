/**
 * Face aging and de-aging using MediaPipe face mesh landmarks (468 points)
 * combined with canvas pixel manipulation.
 *
 * Aging effects: face shape warping, wrinkle lines, skin texture noise,
 * desaturation, and hair greying.
 *
 * De-aging effects: skin smoothing, eye enlargement, tighter jawline,
 * and color boost.
 */

import type { FaceKeypoint, AgeTransformSettings } from '../types'
import { blurCanvas, boxBlur } from './blur'
import { tunedRadius, type EffectScale } from './effectScale'
import { FACE_REGIONS } from './faceMesh'
import { computeFaceEllipse } from './faceReshape'
import { warpPixels } from './warp'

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
    const pushOut = strength * 0.07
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
        const dy = -Math.max(0, y - cy) * sagDown * wt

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

    const thinStrength = strength * 0.03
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
        const dy = (y - lipCy) * thinStrength * wt

        const idx = ((y - by0) * bw + (x - bx0)) * 2
        if (idx >= 0 && idx + 1 < dispXY.length) {
          dispXY[idx + 1] += dy
        }
      }
    }
  }
}

/* ── Aging: wrinkle lines ──────────────────────────────────────────── */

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

function drawWrinkleLines(
  ctx: CanvasRenderingContext2D,
  keypoints: FaceKeypoint[],
  strength: number,
  unit: number
): void {
  // Reduce wrinkle intensity proportionally when face is turned
  const frontality = computeFaceFrontalityFactor(keypoints)
  const effectiveStrength = strength * frontality
  const alpha = 0.15 * effectiveStrength
  if (alpha < 0.002) return

  ctx.save()
  ctx.strokeStyle = `rgba(0,0,0,${clamp(alpha, 0, 0.4)})`
  ctx.lineWidth = 1.5 * unit
  ctx.lineCap = 'round'

  // Forehead wrinkles: horizontal wavy lines between top of head (10) and eyebrows
  const topPt = keypoints[10]
  const leftBrow = keypoints[67]
  const rightBrow = keypoints[297]
  if (topPt && leftBrow && rightBrow) {
    const leftAnchor = keypoints[109] || leftBrow
    const rightAnchor = keypoints[338] || rightBrow

    const browMidY = (leftBrow.y + rightBrow.y) / 2
    const foreheadH = browMidY - topPt.y
    if (foreheadH > 5 * unit) {
      const lineCount = Math.min(4, Math.max(2, Math.round(3 * effectiveStrength)))
      for (let i = 0; i < lineCount; i++) {
        const t = (i + 1) / (lineCount + 1)
        const baseY = topPt.y + foreheadH * t

        const leftX = leftAnchor.x + (leftBrow.x - leftAnchor.x) * 0.3
        const rightX = rightAnchor.x + (rightBrow.x - rightAnchor.x) * 0.3
        const midX = (leftX + rightX) / 2

        const wave = foreheadH * 0.03 * Math.sin(i * 1.7)

        ctx.beginPath()
        ctx.moveTo(leftX, baseY + wave)
        ctx.quadraticCurveTo(midX, baseY - wave * 1.5, rightX, baseY + wave * 0.8)
        ctx.stroke()
      }
    }
  }

  // Crow's feet: radiating lines from outer eye corners
  const leftOuterEye = keypoints[33]
  const rightOuterEye = keypoints[263]
  for (const corner of [leftOuterEye, rightOuterEye]) {
    if (!corner) continue
    const dir = corner === leftOuterEye ? -1 : 1
    const lineCount = Math.min(4, Math.max(2, Math.round(3 * effectiveStrength)))
    const len = dist(keypoints[33] || corner, keypoints[133] || corner) * 0.4

    for (let i = 0; i < lineCount; i++) {
      const angle = (dir > 0 ? 0 : Math.PI) + (i - (lineCount - 1) / 2) * 0.25
      ctx.beginPath()
      ctx.moveTo(corner.x, corner.y)
      ctx.lineTo(
        corner.x + Math.cos(angle) * len * dir,
        corner.y + Math.sin(angle) * len * 0.8
      )
      ctx.stroke()
    }
  }

  // Nasolabial folds: nose sides down to mouth corners
  const noseLeft = keypoints[129]
  const noseRight = keypoints[358]
  const mouthLeft = keypoints[61]
  const mouthRight = keypoints[291]
  if (noseLeft && mouthLeft) {
    const cpx = noseLeft.x - (mouthLeft.x - noseLeft.x) * 0.3
    const cpy = (noseLeft.y + mouthLeft.y) / 2
    ctx.beginPath()
    ctx.moveTo(noseLeft.x, noseLeft.y)
    ctx.quadraticCurveTo(cpx, cpy, mouthLeft.x, mouthLeft.y)
    ctx.stroke()
  }
  if (noseRight && mouthRight) {
    const cpx = noseRight.x + (noseRight.x - mouthRight.x) * 0.3
    const cpy = (noseRight.y + mouthRight.y) / 2
    ctx.beginPath()
    ctx.moveTo(noseRight.x, noseRight.y)
    ctx.quadraticCurveTo(cpx, cpy, mouthRight.x, mouthRight.y)
    ctx.stroke()
  }

  // Under-eye lines
  for (const eyeRegion of [FACE_REGIONS.leftEye, FACE_REGIONS.rightEye]) {
    const pts = eyeRegion.map(i => keypoints[i]).filter(Boolean)
    if (pts.length < 6) continue

    const bottomPts = pts.slice(0, Math.ceil(pts.length / 2))
    bottomPts.sort((a, b) => a.x - b.x)

    // Offset slightly below
    const offset = 3 * effectiveStrength * unit
    ctx.beginPath()
    ctx.moveTo(bottomPts[0].x, bottomPts[0].y + offset)
    for (let i = 1; i < bottomPts.length; i++) {
      const prev = bottomPts[i - 1]
      const cur = bottomPts[i]
      ctx.quadraticCurveTo(
        (prev.x + cur.x) / 2,
        (prev.y + cur.y) / 2 + offset + unit,
        cur.x,
        cur.y + offset
      )
    }
    ctx.stroke()
  }

  ctx.restore()
}

/* ── Aging: skin texture (noise + desaturate) ──────────────────────── */

/** Random values from -1 to 1 with grains of `size` pixels, so they stay visible at any resolution. */
function createNoise(width: number, height: number, size: number): (x: number, y: number) => number {
  const columns = Math.ceil(width / size) + 1
  const grid = Float32Array.from({ length: columns * (Math.ceil(height / size) + 1) }, () => Math.random() * 2 - 1)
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

function applySkinTexture(
  imageData: ImageData,
  skinMask: Float32Array,
  strength: number,
  unit: number
): void {
  const { data, width, height } = imageData
  const noiseAmp = 12 * strength
  const desatAmount = clamp(strength * 0.25, 0, 0.5)
  const noiseAt = createNoise(width, height, unit)

  for (let i = 0; i < width * height; i++) {
    if (!skinMask[i]) continue

    const idx = i * 4
    let r = data[idx]
    let g = data[idx + 1]
    let b = data[idx + 2]

    // Brightness noise
    const noise = noiseAt(i % width, Math.floor(i / width)) * noiseAmp
    r = clamp(r + noise, 0, 255)
    g = clamp(g + noise, 0, 255)
    b = clamp(b + noise, 0, 255)

    // Desaturate
    const gray = 0.299 * r + 0.587 * g + 0.114 * b
    r = r + (gray - r) * desatAmount
    g = g + (gray - g) * desatAmount
    b = b + (gray - b) * desatAmount

    const m = skinMask[i]
    data[idx] = Math.round(data[idx] + (r - data[idx]) * m)
    data[idx + 1] = Math.round(data[idx + 1] + (g - data[idx + 1]) * m)
    data[idx + 2] = Math.round(data[idx + 2] + (b - data[idx + 2]) * m)
  }
}

/* ── Aging: hair greying ───────────────────────────────────────────── */

function applyHairGrey(
  imageData: ImageData,
  keypoints: FaceKeypoint[],
  strength: number
): void {
  const { data, width } = imageData

  // Build a mask for the hair region above the forehead
  const topIndices = [10, 338, 297, 332, 284]
  const topPts = topIndices.map(i => keypoints[i]).filter(Boolean)
  if (topPts.length < 3) return

  // Use face oval to get accurate face width for bounding the hair region
  const ellipse = computeFaceEllipse(keypoints)
  if (!ellipse) return

  let minTopY = Infinity, maxTopX = -Infinity, minTopX = Infinity
  topPts.forEach(p => {
    minTopY = Math.min(minTopY, p.y)
    maxTopX = Math.max(maxTopX, p.x)
    minTopX = Math.min(minTopX, p.x)
  })

  // Hair region: above forehead, horizontally constrained to face oval width
  const faceHalfW = ellipse.rx * 1.1
  const hairTop = Math.max(0, Math.floor(minTopY - ellipse.ry * 0.5))
  const hairBottom = Math.floor(minTopY)
  const hairLeft = Math.max(0, Math.floor(ellipse.cx - faceHalfW))
  const hairRight = Math.min(width - 1, Math.ceil(ellipse.cx + faceHalfW))

  if (hairBottom <= hairTop) return

  const greyBlend = clamp(strength * 0.6, 0, 0.8)

  for (let y = hairTop; y <= hairBottom; y++) {
    for (let x = hairLeft; x <= hairRight; x++) {
      const idx = (y * width + x) * 4
      const r = data[idx]
      const g = data[idx + 1]
      const b = data[idx + 2]
      const a = data[idx + 3]
      if (a < 10) continue

      const lum = 0.299 * r + 0.587 * g + 0.114 * b

      // Skip very bright pixels (likely background)
      if (lum > 220) continue
      // Skip very dark pixels (likely shadows/dark background, not hair)
      if (lum < 8) continue

      // Skip highly saturated pixels (likely colored background, not hair)
      const mx = Math.max(r, g, b)
      const mn = Math.min(r, g, b)
      const sat = mx > 0 ? (mx - mn) / mx : 0
      if (sat > 0.6) continue

      // Vertical fade: stronger near forehead, weaker at top edge
      const vertT = (y - hairTop) / Math.max(1, hairBottom - hairTop)
      const fade = vertT * greyBlend

      const grey = lum * 1.1
      data[idx] = clamp(Math.round(r + (grey - r) * fade), 0, 255)
      data[idx + 1] = clamp(Math.round(g + (grey - g) * fade), 0, 255)
      data[idx + 2] = clamp(Math.round(b + (grey - b) * fade), 0, 255)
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
    for (let i = p * 4; i < p * 4 + 3; i++) data[i] = Math.round(data[i] + (Math.min(255, smooth[i] + brighten) - data[i]) * skinMask[p])
  }
}

/* ── De-aging: eye enlargement via displacement ────────────────────── */

function buildEyeEnlargement(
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
        if (wt <= 0.001) continue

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
  } else {
    // De-aging pipeline
    buildEyeEnlargement(dispXY, width, height, keypoints, absStrength, bx0, by0, bw)
    buildTighterJawline(dispXY, width, height, keypoints, absStrength, bx0, by0, bw)
  }

  // Apply displacement field via bilinear sampling
  const srcImageData = wCtx.getImageData(0, 0, width, height)
  const dstImageData = new ImageData(new Uint8ClampedArray(srcImageData.data), width, height)
  if (warpPixels(srcImageData.data, dstImageData.data, width, height, { x: bx0, y: by0, width: bw, height: bh, offsets: dispXY })) {
    wCtx.putImageData(dstImageData, 0, 0)
  }

  // Build skin mask for pixel-level effects
  const skinMask = buildSkinMask(width, height, keypoints, scale.unit)

  if (isAging) {
    const lines = document.createElement('canvas')
    lines.width = width
    lines.height = height
    drawWrinkleLines(lines.getContext('2d')!, keypoints, absStrength, scale.unit)
    // Only on the photo itself, not where a background was removed
    wCtx.globalCompositeOperation = 'source-atop'
    wCtx.drawImage(softenAt(lines, scale.unit), 0, 0)
    wCtx.globalCompositeOperation = 'source-over'

    // Skin texture noise + desaturation
    const texData = wCtx.getImageData(0, 0, width, height)
    applySkinTexture(texData, skinMask, absStrength, scale.unit)

    // Hair greying (offset >= 20 means ageStrength >= 0.5 at 100% intensity)
    if (settings.offset >= 20) {
      const greyStrength = clamp((settings.offset - 20) / 20, 0, 1) * (settings.intensity / 100)
      applyHairGrey(texData, keypoints, greyStrength)
    }

    wCtx.putImageData(texData, 0, 0)
  } else {
    // De-aging: smooth skin, boost color
    const smoothData = wCtx.getImageData(0, 0, width, height)
    applySkinSmooth(smoothData, skinMask, absStrength, scale.unit)
    applyColorBoost(smoothData, skinMask, absStrength)
    wCtx.putImageData(smoothData, 0, 0)
  }

  return work
}
