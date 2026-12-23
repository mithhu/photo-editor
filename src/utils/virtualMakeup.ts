/**
 * Virtual makeup using face mesh landmarks.
 * Applies color overlays to specific face regions (lips, cheeks, eyes).
 *
 * All functions accept keypoints directly — caller handles face detection.
 */

import { blurCanvas } from './blur'
import type { EffectScale } from './effectScale'
import { FACE_REGIONS } from './faceMesh'
import type { FaceKeypoint, MakeupSettings, MakeupItem } from '../types'

interface RGB {
  r: number
  g: number
  b: number
}

interface MakeupPreset {
  name: string
  lipstick: MakeupItem
  blush: MakeupItem
  eyeliner: MakeupItem
  eyeshadow: MakeupItem
}

function hexToRgb(hex: string): RGB {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  } : { r: 180, g: 60, b: 80 }
}

function drawRegion(ctx: CanvasRenderingContext2D, keypoints: FaceKeypoint[], indices: number[]): void {
  const pts = indices.map(i => keypoints[i]).filter(Boolean)
  if (pts.length < 3) return

  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y)
  }
  ctx.closePath()
  ctx.fill()
}

function applyLipstick(canvas: HTMLCanvasElement | OffscreenCanvas, keypoints: FaceKeypoint[], color: string, opacity: number, { unit }: EffectScale): void {
  if (opacity <= 0) return

  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const { r, g, b } = hexToRgb(color)
  const alpha = (opacity / 100) * 0.55

  const overlay = new OffscreenCanvas(canvas.width, canvas.height)
  const octx = overlay.getContext('2d') as OffscreenCanvasRenderingContext2D

  octx.fillStyle = `rgba(${r},${g},${b},1)`
  drawRegion(octx as unknown as CanvasRenderingContext2D, keypoints, FACE_REGIONS.lips)

  const feathered = blurCanvas(overlay, 3 * unit)

  // Lips meet teeth at a sharper edge than skin, so the mouth is cut out after the wide blur
  octx.clearRect(0, 0, overlay.width, overlay.height)
  drawRegion(octx as unknown as CanvasRenderingContext2D, keypoints, FACE_REGIONS.innerLips)
  const lips = feathered.getContext('2d') as OffscreenCanvasRenderingContext2D
  lips.globalCompositeOperation = 'destination-out'
  lips.drawImage(blurCanvas(overlay, unit), 0, 0)

  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(feathered, 0, 0)
  ctx.globalCompositeOperation = 'source-over'

  ctx.globalCompositeOperation = 'color'
  ctx.globalAlpha = alpha * 0.5
  ctx.drawImage(feathered, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

function applyBlush(canvas: HTMLCanvasElement | OffscreenCanvas, keypoints: FaceKeypoint[], color: string, opacity: number, { unit }: EffectScale): void {
  if (opacity <= 0) return

  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const { r, g, b } = hexToRgb(color)
  const alpha = (opacity / 100) * 0.35

  const overlay = new OffscreenCanvas(canvas.width, canvas.height)
  const octx = overlay.getContext('2d') as OffscreenCanvasRenderingContext2D

  octx.fillStyle = `rgba(${r},${g},${b},1)`
  drawRegion(octx as unknown as CanvasRenderingContext2D, keypoints, FACE_REGIONS.leftCheek)
  drawRegion(octx as unknown as CanvasRenderingContext2D, keypoints, FACE_REGIONS.rightCheek)

  const feathered = blurCanvas(overlay, 15 * unit)

  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(feathered, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

function applyEyeliner(canvas: HTMLCanvasElement | OffscreenCanvas, keypoints: FaceKeypoint[], color: string, opacity: number, { unit, photoWidth }: EffectScale): void {
  if (opacity <= 0) return

  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const { r, g, b } = hexToRgb(color)
  const alpha = (opacity / 100) * 0.7

  const overlay = new OffscreenCanvas(canvas.width, canvas.height)
  const octx = overlay.getContext('2d') as OffscreenCanvasRenderingContext2D

  octx.strokeStyle = `rgba(${r},${g},${b},1)`
  octx.lineWidth = Math.max(1, photoWidth * 0.002) * unit
  octx.lineCap = 'round'
  octx.lineJoin = 'round'

  for (const eyeRegion of [FACE_REGIONS.leftEye, FACE_REGIONS.rightEye]) {
    const pts = eyeRegion.slice(0, Math.ceil(eyeRegion.length / 2))
      .map((i: number) => keypoints[i]).filter(Boolean)
    if (pts.length < 2) continue

    octx.beginPath()
    octx.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
      octx.lineTo(pts[i].x, pts[i].y)
    }
    octx.stroke()
  }

  const feathered = blurCanvas(overlay, unit)

  ctx.globalAlpha = alpha
  ctx.drawImage(feathered, 0, 0)
  ctx.globalAlpha = 1
}

function applyEyeshadow(canvas: HTMLCanvasElement | OffscreenCanvas, keypoints: FaceKeypoint[], color: string, opacity: number, { unit }: EffectScale): void {
  if (opacity <= 0) return

  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  const { r, g, b } = hexToRgb(color)
  const alpha = (opacity / 100) * 0.4

  const overlay = new OffscreenCanvas(canvas.width, canvas.height)
  const octx = overlay.getContext('2d') as OffscreenCanvasRenderingContext2D

  for (const [eyeRegion, browRegion] of [
    [FACE_REGIONS.leftEye, FACE_REGIONS.leftEyebrow],
    [FACE_REGIONS.rightEye, FACE_REGIONS.rightEyebrow],
  ]) {
    const eyePts = eyeRegion.slice(0, Math.ceil(eyeRegion.length / 2))
      .map((i: number) => keypoints[i]).filter(Boolean)
    const browPts = browRegion.map((i: number) => keypoints[i]).filter(Boolean)
    if (eyePts.length < 2 || browPts.length < 2) continue

    octx.fillStyle = `rgba(${r},${g},${b},1)`
    octx.beginPath()
    octx.moveTo(eyePts[0].x, eyePts[0].y)
    for (const p of eyePts) octx.lineTo(p.x, p.y)
    for (let i = browPts.length - 1; i >= 0; i--) {
      octx.lineTo(browPts[i].x, browPts[i].y)
    }
    octx.closePath()
    octx.fill()
  }

  const feathered = blurCanvas(overlay, 8 * unit)

  ctx.globalAlpha = alpha
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(feathered, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

/**
 * Apply all makeup effects to a canvas using pre-detected keypoints.
 * Does NOT call face detection — caller provides keypoints.
 */
export function applyMakeupToCanvas(canvas: HTMLCanvasElement | OffscreenCanvas, keypoints: FaceKeypoint[], settings: MakeupSettings, scale: EffectScale): void {
  const {
    lipstick = { color: '#cc3355', opacity: 0 },
    blush = { color: '#e88899', opacity: 0 },
    eyeliner = { color: '#222222', opacity: 0 },
    eyeshadow = { color: '#886699', opacity: 0 },
  } = settings

  if (lipstick.opacity > 0) applyLipstick(canvas, keypoints, lipstick.color, lipstick.opacity, scale)
  if (blush.opacity > 0) applyBlush(canvas, keypoints, blush.color, blush.opacity, scale)
  if (eyeliner.opacity > 0) applyEyeliner(canvas, keypoints, eyeliner.color, eyeliner.opacity, scale)
  if (eyeshadow.opacity > 0) applyEyeshadow(canvas, keypoints, eyeshadow.color, eyeshadow.opacity, scale)
}

export const MAKEUP_PRESETS: Record<string, MakeupPreset> = {
  natural: {
    name: 'Natural',
    lipstick: { color: '#d4837c', opacity: 30 },
    blush: { color: '#e8a0a0', opacity: 20 },
    eyeliner: { color: '#555555', opacity: 15 },
    eyeshadow: { color: '#c4a882', opacity: 10 },
  },
  glam: {
    name: 'Glam',
    lipstick: { color: '#cc2244', opacity: 60 },
    blush: { color: '#e87788', opacity: 40 },
    eyeliner: { color: '#111111', opacity: 50 },
    eyeshadow: { color: '#886699', opacity: 35 },
  },
  soft: {
    name: 'Soft',
    lipstick: { color: '#e09090', opacity: 25 },
    blush: { color: '#f0b0b0', opacity: 25 },
    eyeliner: { color: '#888888', opacity: 10 },
    eyeshadow: { color: '#d4b8cc', opacity: 15 },
  },
  bold: {
    name: 'Bold',
    lipstick: { color: '#aa1133', opacity: 70 },
    blush: { color: '#dd6677', opacity: 45 },
    eyeliner: { color: '#000000', opacity: 60 },
    eyeshadow: { color: '#663399', opacity: 45 },
  },
  korean: {
    name: 'K-Beauty',
    lipstick: { color: '#e06070', opacity: 40 },
    blush: { color: '#f0a8b0', opacity: 30 },
    eyeliner: { color: '#555555', opacity: 20 },
    eyeshadow: { color: '#e0c0b0', opacity: 15 },
  },
}
