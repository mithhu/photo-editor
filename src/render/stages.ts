/**
 * Drawing steps that run on top of the colour-graded photo, in order.
 * `ctx` is scaled so that one unit is one layout (CSS) pixel; raw pixel work
 * uses the canvas' real dimensions. Keep both in mind when adding a step, or
 * the result will differ between the preview and a full-size export.
 */
import type { BrushStroke, EditState, FaceKeypoint, FaceStickerInstance, Frame, ShapeOverlay } from '../types'
import { boxBlur } from '../utils/blur'
import { applyLightLeak } from '../utils/lightLeaks'
import { drawEffectOverlay, type EffectOverlayType } from '../utils/effectOverlays'
import { computeStickerPosition } from '../utils/faceStickerPlacement'
import { layoutText } from './textLayout'
import { transformPoint, type Layout, type Matrix, type Size } from './layout'

const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

export interface StageContext {
  ctx: CanvasRenderingContext2D
  layout: Layout
  toLayout: Matrix
  pixelRatio: number
  source: Size
  edits: EditState
  faceKeypoints?: FaceKeypoint[] | null
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  displayW: number,
  displayH: number,
  frame: Frame,
): void {
  if (!frame || frame.type === 'none') return
  const w = frame.width || 10
  const color = frame.color || '#ffffff'

  ctx.save()
  switch (frame.type) {
    case 'simple': {
      ctx.strokeStyle = color
      ctx.lineWidth = w
      ctx.strokeRect(w / 2, w / 2, displayW - w, displayH - w)
      break
    }
    case 'rounded': {
      const r = Math.min(w * 2, displayW / 4, displayH / 4)
      ctx.globalCompositeOperation = 'destination-in'
      ctx.beginPath()
      ctx.roundRect(0, 0, displayW, displayH, r)
      ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = color
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.roundRect(w / 2, w / 2, displayW - w, displayH - w, Math.max(0, r - w / 2))
      ctx.stroke()
      break
    }
    case 'shadow': {
      const grad = ctx.createRadialGradient(
        displayW / 2, displayH / 2, Math.min(displayW, displayH) * 0.35,
        displayW / 2, displayH / 2, Math.max(displayW, displayH) * 0.55
      )
      grad.addColorStop(0, 'rgba(0,0,0,0)')
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(1, w / 25)})`)
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, displayW, displayH)
      break
    }
    case 'polaroid': {
      const side = Math.max(4, w * 0.6)
      const top = Math.max(4, w * 0.6)
      const bottom = Math.max(16, w * 2.5)
      ctx.fillStyle = color
      ctx.fillRect(0, 0, displayW, top)
      ctx.fillRect(0, displayH - bottom, displayW, bottom)
      ctx.fillRect(0, 0, side, displayH)
      ctx.fillRect(displayW - side, 0, side, displayH)
      break
    }
    case 'film': {
      const borderH = Math.max(14, w * 1.2)
      ctx.fillStyle = '#111111'
      ctx.fillRect(0, 0, displayW, borderH)
      ctx.fillRect(0, displayH - borderH, displayW, borderH)
      const holeR = Math.max(3, borderH * 0.22)
      const holeSpacing = Math.max(holeR * 4, 20)
      ctx.fillStyle = '#f5f5f5'
      for (let x = holeSpacing / 2; x < displayW; x += holeSpacing) {
        ctx.beginPath()
        ctx.arc(x, borderH / 2, holeR, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(x, displayH - borderH / 2, holeR, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'vintage': {
      const outerW = Math.max(3, w * 0.7)
      const innerW = Math.max(1, w * 0.25)
      const gap = Math.max(2, w * 0.3)
      ctx.strokeStyle = color
      ctx.lineWidth = outerW
      ctx.strokeRect(outerW / 2, outerW / 2, displayW - outerW, displayH - outerW)
      ctx.lineWidth = innerW
      const inset = outerW + gap
      ctx.strokeRect(inset + innerW / 2, inset + innerW / 2, displayW - 2 * inset - innerW, displayH - 2 * inset - innerW)
      const cLen = Math.max(6, w * 0.8)
      const cInset = outerW / 2
      ctx.lineWidth = Math.max(1, outerW * 0.6)
      const corners: [number, number, number, number][] = [
        [cInset, cInset, 1, 1],
        [displayW - cInset, cInset, -1, 1],
        [cInset, displayH - cInset, 1, -1],
        [displayW - cInset, displayH - cInset, -1, -1],
      ]
      corners.forEach(([cx, cy, dx, dy]) => {
        ctx.beginPath()
        ctx.moveTo(cx, cy + dy * cLen)
        ctx.lineTo(cx + dx * cLen * 0.3, cy + dy * cLen * 0.3)
        ctx.lineTo(cx + dx * cLen, cy)
        ctx.stroke()
      })
      break
    }
    case 'gradient': {
      const gradT = ctx.createLinearGradient(0, 0, 0, w)
      gradT.addColorStop(0, color)
      gradT.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradT
      ctx.fillRect(0, 0, displayW, w)

      const gradB = ctx.createLinearGradient(0, displayH, 0, displayH - w)
      gradB.addColorStop(0, color)
      gradB.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradB
      ctx.fillRect(0, displayH - w, displayW, w)

      const gradL = ctx.createLinearGradient(0, 0, w, 0)
      gradL.addColorStop(0, color)
      gradL.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradL
      ctx.fillRect(0, 0, w, displayH)

      const gradR = ctx.createLinearGradient(displayW, 0, displayW - w, 0)
      gradR.addColorStop(0, color)
      gradR.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradR
      ctx.fillRect(displayW - w, 0, w, displayH)
      break
    }
  }
  ctx.restore()
}

function applyMasks(ctx: CanvasRenderingContext2D, masks: unknown[]): void {
  const pw = ctx.canvas.width, ph = ctx.canvas.height
  const maskData = ctx.getImageData(0, 0, pw, ph)
  const md = maskData.data
  for (let i = 0; i < md.length; i += 4) {
    const pixelIndex = i / 4
    const px = (pixelIndex % pw) / pw
    const py = Math.floor(pixelIndex / pw) / ph
    ;(masks as Record<string, unknown>[]).forEach((mask) => {
      let weight = 0
      if (mask.type === 'radial') {
        const dx = (px - ((mask.centerX as number) ?? 0.5)) / (((mask.radiusX as number) ?? 0.3) || 0.3)
        const dy = (py - ((mask.centerY as number) ?? 0.5)) / (((mask.radiusY as number) ?? 0.3) || 0.3)
        const dist = Math.sqrt(dx * dx + dy * dy)
        const feather = (mask.feather as number) ?? 0.5
        weight = 1 - Math.min(1, Math.max(0, (dist - (1 - feather)) / feather))
      } else if (mask.type === 'linear') {
        const dx = ((mask.endX as number) ?? 1) - ((mask.startX as number) ?? 0)
        const dy = ((mask.endY as number) ?? 0.5) - ((mask.startY as number) ?? 0.5)
        const len = Math.sqrt(dx * dx + dy * dy) || 0.001
        const t = ((px - ((mask.startX as number) ?? 0)) * dx + (py - ((mask.startY as number) ?? 0.5)) * dy) / (len * len)
        weight = Math.min(1, Math.max(0, t))
      }
      if (mask.invert) weight = 1 - weight
      if (weight <= 0) return
      const br = ((mask.brightness as number) ?? 0) * weight * 60
      const ct = 1 + ((mask.contrast as number) ?? 0) * weight * 0.5
      const st = 1 + ((mask.saturation as number) ?? 0) * weight * 0.5
      md[i] = Math.min(255, Math.max(0, md[i] + br))
      md[i + 1] = Math.min(255, Math.max(0, md[i + 1] + br))
      md[i + 2] = Math.min(255, Math.max(0, md[i + 2] + br))
      if (ct !== 1) {
        md[i] = Math.min(255, Math.max(0, ((md[i] / 255 - 0.5) * ct + 0.5) * 255))
        md[i + 1] = Math.min(255, Math.max(0, ((md[i + 1] / 255 - 0.5) * ct + 0.5) * 255))
        md[i + 2] = Math.min(255, Math.max(0, ((md[i + 2] / 255 - 0.5) * ct + 0.5) * 255))
      }
      if (st !== 1) {
        const gray = 0.299 * md[i] + 0.587 * md[i + 1] + 0.114 * md[i + 2]
        md[i] = Math.min(255, Math.max(0, gray + (md[i] - gray) * st))
        md[i + 1] = Math.min(255, Math.max(0, gray + (md[i + 1] - gray) * st))
        md[i + 2] = Math.min(255, Math.max(0, gray + (md[i + 2] - gray) * st))
      }
    })
  }
  ctx.putImageData(maskData, 0, 0)
}

function applyColorSplash(ctx: CanvasRenderingContext2D, colorSplash: EditState['colorSplash']): void {
  const pw = ctx.canvas.width, ph = ctx.canvas.height
  if (colorSplash?.enabled) {
    const imgData = ctx.getImageData(0, 0, pw, ph)
    const d = imgData.data
    const targetHue = colorSplash.hue
    const range = colorSplash.range
    const boost = colorSplash.saturation ?? 1
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
      const delta = mx - mn
      let h = 0
      if (delta > 0) {
        if (mx === r) h = 60 * (((g - b) / delta) % 6)
        else if (mx === g) h = 60 * ((b - r) / delta + 2)
        else h = 60 * ((r - g) / delta + 4)
        if (h < 0) h += 360
      }
      const sat = mx > 0 ? delta / mx : 0
      let hueDiff = Math.abs(h - targetHue)
      if (hueDiff > 180) hueDiff = 360 - hueDiff
      if (hueDiff > range || sat < 0.08) {
        const gray = Math.round((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]))
        d[i] = gray
        d[i + 1] = gray
        d[i + 2] = gray
      } else if (boost !== 1) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
        d[i] = Math.min(255, Math.max(0, gray + (d[i] - gray) * boost))
        d[i + 1] = Math.min(255, Math.max(0, gray + (d[i + 1] - gray) * boost))
        d[i + 2] = Math.min(255, Math.max(0, gray + (d[i + 2] - gray) * boost))
      }
    }
    ctx.putImageData(imgData, 0, 0)
  }
}

function applyMirror(ctx: CanvasRenderingContext2D, mirrorEffect: EditState['mirrorEffect']): void {
  const canvas = ctx.canvas
  if (mirrorEffect?.type && mirrorEffect.type !== 'none') {
    const pw = canvas.width, ph = canvas.height
    const tmp = document.createElement('canvas')
    tmp.width = pw
    tmp.height = ph
    const tctx = tmp.getContext('2d')!
    tctx.drawImage(canvas, 0, 0)
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, pw, ph)
    const hw = pw / 2, hh = ph / 2
    if (mirrorEffect.type === 'horizontal') {
      ctx.drawImage(tmp, 0, 0, hw, ph, 0, 0, hw, ph)
      ctx.save(); ctx.translate(pw, 0); ctx.scale(-1, 1)
      ctx.drawImage(tmp, 0, 0, hw, ph, 0, 0, hw, ph)
      ctx.restore()
    } else if (mirrorEffect.type === 'vertical') {
      ctx.drawImage(tmp, 0, 0, pw, hh, 0, 0, pw, hh)
      ctx.save(); ctx.translate(0, ph); ctx.scale(1, -1)
      ctx.drawImage(tmp, 0, 0, pw, hh, 0, 0, pw, hh)
      ctx.restore()
    } else if (mirrorEffect.type === 'quad') {
      ctx.drawImage(tmp, 0, 0, hw, hh, 0, 0, hw, hh)
      ctx.save(); ctx.translate(pw, 0); ctx.scale(-1, 1)
      ctx.drawImage(tmp, 0, 0, hw, hh, 0, 0, hw, hh)
      ctx.restore()
      ctx.save(); ctx.translate(0, ph); ctx.scale(1, -1)
      ctx.drawImage(tmp, 0, 0, hw, hh, 0, 0, hw, hh)
      ctx.restore()
      ctx.save(); ctx.translate(pw, ph); ctx.scale(-1, -1)
      ctx.drawImage(tmp, 0, 0, hw, hh, 0, 0, hw, hh)
      ctx.restore()
    } else if (mirrorEffect.type === 'kaleidoscope') {
      // One slice right of the centre, repeated and mirrored around it. A tall
      // photo is enlarged so the slice reaches the top and bottom.
      const cover = Math.max(1, ph / pw)
      const slice = Math.PI / 4
      const reach = pw + ph
      for (let i = 0; i < 8; i++) {
        const mirrored = i % 2 === 1
        ctx.save()
        ctx.translate(hw, hh)
        ctx.rotate((mirrored ? i + 1 : i) * slice)
        if (mirrored) ctx.scale(1, -1)
        ctx.beginPath()
        ctx.moveTo(-1, 0)
        // A little overlap, or hairlines show between the slices
        ctx.arc(0, 0, reach, -0.002, slice + 0.002)
        ctx.closePath()
        ctx.clip()
        ctx.scale(cover, cover)
        ctx.drawImage(tmp, -hw, -hh)
        ctx.restore()
      }
    }
    ctx.restore()
  }
}

/** Light leaks, local masks, overlays, colour splash, mirror and frame. */
export function drawPostEffects({ ctx, layout, pixelRatio, edits }: StageContext): void {
  const { lightLeak, masks, effectOverlay, colorSplash, mirrorEffect, frame } = edits
  const { width, height } = layout
  if (lightLeak && lightLeak.type !== 'none' && lightLeak.intensity > 0) {
    applyLightLeak(ctx, width, height, lightLeak.type, lightLeak.intensity, pixelRatio)
  }
  if (masks?.length) applyMasks(ctx, masks)
  if (effectOverlay && effectOverlay.type !== 'none' && effectOverlay.intensity > 0) {
    drawEffectOverlay(ctx, width, height, {
      type: effectOverlay.type as EffectOverlayType,
      intensity: effectOverlay.intensity,
      seed: effectOverlay.seed,
    })
  }
  applyColorSplash(ctx, colorSplash)
  applyMirror(ctx, mirrorEffect)
  if (frame && frame.type !== 'none' && (frame.width > 0 || frame.type === 'shadow')) {
    drawFrame(ctx, width, height, frame)
  }
}

function traceStroke(ctx: CanvasRenderingContext2D, stroke: BrushStroke, w: number, h: number, lineWidth: number): void {
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h)
  for (let i = 1; i < stroke.points.length; i++) ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h)
  // A click makes a dot; a line needs some length to be drawn at all
  if (stroke.points.length === 1) ctx.lineTo(stroke.points[0].x * w + 0.01, stroke.points[0].y * h)
  ctx.stroke()
}

function drawBlurStroke(ctx: CanvasRenderingContext2D, stroke: BrushStroke, w: number, h: number, pixelRatio: number): void {
  const { width: pw, height: ph } = ctx.canvas
  const radius = Math.max(2, Math.round((stroke.size ?? 5) * 0.5))
  const blurPx = Math.max(1, Math.round(Math.max(1, Math.round(radius * 0.4)) * pixelRatio))
  const pad = radius * pixelRatio + blurPx + 1
  const xs = stroke.points.map((p) => p.x * pw), ys = stroke.points.map((p) => p.y * ph)
  const min = (v: number[]): number => v.reduce((a, b) => Math.min(a, b), Infinity)
  const max = (v: number[]): number => v.reduce((a, b) => Math.max(a, b), -Infinity)
  const x0 = Math.max(0, Math.floor(min(xs) - pad)), y0 = Math.max(0, Math.floor(min(ys) - pad))
  const x1 = Math.min(pw, Math.ceil(max(xs) + pad)), y1 = Math.min(ph, Math.ceil(max(ys) + pad))
  if (x1 <= x0 || y1 <= y0) return

  const region = ctx.getImageData(x0, y0, x1 - x0, y1 - y0)
  boxBlur(region.data, region.width, region.height, blurPx)
  const patch = document.createElement('canvas')
  patch.width = region.width
  patch.height = region.height
  const pctx = patch.getContext('2d')!
  pctx.putImageData(region, 0, 0)
  // Keep only what the brush touched.
  pctx.globalCompositeOperation = 'destination-in'
  pctx.setTransform(pixelRatio, 0, 0, pixelRatio, -x0, -y0)
  traceStroke(pctx, stroke, w, h, radius * 2)

  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = stroke.opacity ?? 1
  ctx.drawImage(patch, x0, y0)
  ctx.restore()
}

export function drawBrushStrokes(ctx: CanvasRenderingContext2D, strokes: BrushStroke[], w: number, h: number, pixelRatio: number): void {
  strokes.forEach((stroke) => {
    if (!stroke.points?.length) return
    if (stroke.tool === 'blur') {
      drawBlurStroke(ctx, stroke, w, h, pixelRatio)
      return
    }
    ctx.save()
    ctx.globalAlpha = stroke.opacity ?? 1
    if (stroke.tool === 'eraser') ctx.globalCompositeOperation = 'destination-out'
    ctx.strokeStyle = stroke.color ?? '#ffffff'
    traceStroke(ctx, stroke, w, h, stroke.size ?? 5)
    ctx.restore()
  })
}

function drawShapes(ctx: CanvasRenderingContext2D, w: number, h: number, { shapeOverlays, layerVisibility }: EditState): void {
  if (shapeOverlays?.length) {
    shapeOverlays.forEach((shape: ShapeOverlay) => {
      if (layerVisibility?.[shape.id] === false) return
      const cx = (shape.x ?? 0.5) * w
      const cy = (shape.y ?? 0.5) * h
      const size = shape.size ?? 40
      const color = shape.color ?? '#ffffff'
      const rot = ((shape.rotation ?? 0) * Math.PI) / 180
      ctx.save()
      ctx.globalAlpha = shape.opacity ?? 1
      if (shape.blendMode && shape.blendMode !== 'normal') ctx.globalCompositeOperation = shape.blendMode as GlobalCompositeOperation
      ctx.translate(cx, cy)
      ctx.rotate(rot)
      if (shape.type === 'sticker' && shape.emoji) {
        const fontSize = Math.max(12, size * 0.85)
        ctx.font = `${fontSize}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(shape.emoji, 0, 0)
      } else {
      ctx.fillStyle = color
      if (shape.type === 'square') {
        ctx.fillRect(-size / 2, -size / 2, size, size)
      } else {
        ctx.beginPath()
        switch (shape.type) {
        case 'triangle': {
          const h = (size * Math.sqrt(3)) / 2
          ctx.moveTo(0, -size / 2)
          ctx.lineTo(-size / 2, h / 2)
          ctx.lineTo(size / 2, h / 2)
          ctx.closePath()
          break
        }
        case 'star': {
          const outer = size / 2
          const inner = outer * 0.4
          for (let i = 0; i < 10; i++) {
            const r = i % 2 === 0 ? outer : inner
            const a = (i * Math.PI) / 5 - Math.PI / 2
            const x = r * Math.cos(a)
            const y = r * Math.sin(a)
            if (i === 0) ctx.moveTo(x, y)
            else ctx.lineTo(x, y)
          }
          ctx.closePath()
          break
        }
        case 'heart': {
          const s = size / 4
          ctx.moveTo(0, -s)
          ctx.bezierCurveTo(s * 2, -s * 2, s * 3, s, 0, s * 2)
          ctx.bezierCurveTo(-s * 3, s, -s * 2, -s * 2, 0, -s)
          break
        }
        case 'arrow-right': {
          const w = size / 2
          ctx.moveTo(-w, -w)
          ctx.lineTo(w, 0)
          ctx.lineTo(-w, w)
          ctx.closePath()
          break
        }
        case 'arrow-up': {
          const w = size / 2
          ctx.moveTo(0, -w)
          ctx.lineTo(w, w)
          ctx.lineTo(-w, w)
          ctx.closePath()
          break
        }
        default:
          ctx.arc(0, 0, size / 2, 0, Math.PI * 2)
        }
        ctx.fill()
      }
      }
      ctx.restore()
    })
  }
}

export interface StickerLayout { x: number; y: number; size: number; rotation: number }

/** Where a face sticker lands, in layout pixels. Follows crop, rotation and flips. */
export function layoutSticker(
  sticker: FaceStickerInstance,
  keypoints: FaceKeypoint[] | null | undefined,
  source: Size,
  layout: Layout,
  toLayout: Matrix,
): StickerLayout {
  const pos = computeStickerPosition(sticker, keypoints || [], source.w, source.h)
  if (!pos) {
    return { x: layout.width / 2, y: layout.height / 2, size: Math.max(16, sticker.scale * 50), rotation: sticker.rotation }
  }
  const dragged = sticker.manualX !== undefined && sticker.manualY !== undefined
  const at = dragged
    ? { x: pos.x * layout.width, y: pos.y * layout.height }
    : transformPoint(toLayout, { x: pos.x * source.w, y: pos.y * source.h })
  return { ...at, size: Math.max(16, pos.size * layout.scale), rotation: pos.rotation }
}

function drawFaceStickers({ ctx, layout, toLayout, source, edits, faceKeypoints }: StageContext): void {
  edits.faceStickers?.forEach((sticker) => {
    const { x, y, size, rotation } = layoutSticker(sticker, faceKeypoints, source, layout, toLayout)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.font = `${size}px ${EMOJI_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(sticker.emoji, 0, 0)
    ctx.restore()
  })
}

function drawText(ctx: CanvasRenderingContext2D, w: number, h: number, pixelRatio: number, { textOverlays, layerVisibility }: EditState): void {
  if (textOverlays?.length) {
    textOverlays.forEach((t) => {
      if (layerVisibility?.[t.id] === false) return
      ctx.save()
      const tx = (t.x ?? 0.5) * w
      const ty = (t.y ?? 0.5) * h
      ctx.translate(tx, ty)
      if (t.rotation) ctx.rotate((t.rotation * Math.PI) / 180)
      ctx.globalAlpha = t.opacity ?? 1
      if (t.blendMode && t.blendMode !== 'normal') ctx.globalCompositeOperation = t.blendMode as GlobalCompositeOperation
      const { lines, height, lineHeight } = layoutText(ctx, t, w, h)
      ctx.fillStyle = t.color ?? '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (t.textShadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.5)'
        // Canvas shadows ignore the transform, so scale them by hand.
        ctx.shadowBlur = 4 * pixelRatio
        ctx.shadowOffsetX = 2 * pixelRatio
        ctx.shadowOffsetY = 2 * pixelRatio
      }
      lines.forEach((line, i) => ctx.fillText(line, 0, (i + 0.5) * lineHeight - height / 2))
      ctx.restore()
    })
  }
}

function drawDateStamp(ctx: CanvasRenderingContext2D, w: number, h: number, pixelRatio: number, dateStamp: EditState['dateStamp']): void {
  if (dateStamp?.enabled) {
    const now = new Date()
    let stampText = ''
    if (dateStamp.format === 'custom' && dateStamp.text) {
      stampText = dateStamp.text
    } else {
      const y = now.getFullYear(), m = now.getMonth() + 1, d = now.getDate()
      const hh = now.getHours(), mm = now.getMinutes()
      const pad = (n: number) => String(n).padStart(2, '0')
      switch (dateStamp.style) {
        case 'film':
          stampText = dateStamp.format === 'datetime'
            ? `'${String(y).slice(2)}  ${pad(m)}  ${pad(d)}  ${pad(hh)}:${pad(mm)}`
            : `'${String(y).slice(2)}  ${pad(m)}  ${pad(d)}`
          break
        case 'digital':
          stampText = dateStamp.format === 'datetime'
            ? `${y}-${pad(m)}-${pad(d)} ${pad(hh)}:${pad(mm)}`
            : `${y}-${pad(m)}-${pad(d)}`
          break
        case 'minimal':
          stampText = `${pad(d)}.${pad(m)}.${String(y).slice(2)}`
          break
        case 'retro': {
          const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC']
          stampText = dateStamp.format === 'datetime'
            ? `${months[m - 1]} ${pad(d)} ${y}  ${pad(hh)}:${pad(mm)}`
            : `${months[m - 1]} ${pad(d)} ${y}`
          break
        }
        case 'polaroid':
          stampText = `${pad(m)}/${pad(d)}/${String(y).slice(2)}`
          break
        default:
          stampText = `${y}-${pad(m)}-${pad(d)}`
      }
    }
    const fontSize = Math.max(12, Math.min(w, h) * 0.035)
    const margin = fontSize * 1.2
    ctx.save()
    ctx.font = `${dateStamp.style === 'film' || dateStamp.style === 'retro' ? 'bold ' : ''}${fontSize}px ${
      dateStamp.style === 'digital' || dateStamp.style === 'minimal' ? '"Courier New", monospace' :
      dateStamp.style === 'film' ? '"Helvetica Neue", Helvetica, sans-serif' :
      'Georgia, serif'
    }`
    ctx.fillStyle = dateStamp.color || '#ff6b00'
    ctx.globalAlpha = dateStamp.style === 'film' ? 0.85 : 0.9
    ctx.textBaseline = dateStamp.position.startsWith('top') ? 'top' : 'bottom'
    ctx.textAlign = dateStamp.position.endsWith('right') ? 'right' : 'left'
    if (dateStamp.style === 'film') {
      ctx.shadowColor = 'rgba(0,0,0,0.4)'
      ctx.shadowBlur = 2 * pixelRatio
    }
    const x = dateStamp.position.endsWith('right') ? w - margin : margin
    const y = dateStamp.position.startsWith('top') ? margin : h - margin
    ctx.fillText(stampText, x, y)
    ctx.restore()
  }
}

/** Brush strokes, shapes, stickers, text and date stamp. */
export function drawOverlays(stage: StageContext, liveStroke?: BrushStroke | null): void {
  const { ctx, layout, pixelRatio, edits } = stage
  const { width, height } = layout
  const strokes = edits.brushStrokes || []
  drawBrushStrokes(ctx, liveStroke ? [...strokes, liveStroke] : strokes, width, height, pixelRatio)
  drawShapes(ctx, width, height, edits)
  drawFaceStickers(stage)
  drawText(ctx, width, height, pixelRatio, edits)
  drawDateStamp(ctx, width, height, pixelRatio, edits.dateStamp)
}
