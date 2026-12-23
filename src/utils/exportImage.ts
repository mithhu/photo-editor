import type { Size } from '../render/layout'
import { computeExportPlacement, type FitMode } from './exportGeometry'

export interface WatermarkOptions {
  text: string
  position: string
  opacity: number
}

export interface ExportSettings {
  size: Size
  fitMode: FitMode
  mimeType: string
  /** 0 to 1, for formats that have it */
  quality?: number
  watermark: WatermarkOptions | null
}

function drawWatermark(ctx: CanvasRenderingContext2D, { w: width, h: height }: Size, { text, position, opacity }: WatermarkOptions): void {
  const fontSize = Math.max(14, width * 0.03)
  ctx.font = `${fontSize}px sans-serif`
  ctx.fillStyle = `rgba(255,255,255,${opacity})`
  ctx.textBaseline = 'bottom'

  const padding = fontSize
  let x: number, y: number
  if (position === 'bottom-right') {
    ctx.textAlign = 'right'
    x = width - padding
    y = height - padding
  } else if (position === 'bottom-left') {
    ctx.textAlign = 'left'
    x = padding
    y = height - padding
  } else {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    x = width / 2
    y = height / 2
  }
  ctx.fillText(text, x, y)
}

/**
 * Draws the finished file at `scale`, which is 1 for the file itself and less for
 * a preview of it. `source` may be a smaller copy of the photo; `photo` is its real size.
 */
export function drawExport(canvas: HTMLCanvasElement, source: HTMLCanvasElement, photo: Size, settings: ExportSettings, scale: number = 1): void {
  const { size, fitMode, mimeType, watermark } = settings
  canvas.width = Math.max(1, Math.round(size.w * scale))
  canvas.height = Math.max(1, Math.round(size.h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This device ran out of memory for an image this large. Try a smaller size.')
  ctx.scale(canvas.width / size.w, canvas.height / size.h)
  if (mimeType === 'image/jpeg') {
    // JPEG has no transparency, and browsers would turn see-through areas black.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.w, size.h)
  }
  const p = computeExportPlacement(photo, size, fitMode)
  const sx = source.width / photo.w, sy = source.height / photo.h
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, p.sx * sx, p.sy * sy, p.sw * sx, p.sh * sy, p.dx, p.dy, p.dw, p.dh)
  if (watermark?.text) drawWatermark(ctx, size, watermark)
}

export function buildExportCanvas(source: HTMLCanvasElement, settings: ExportSettings): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  drawExport(canvas, source, { w: source.width, h: source.height }, settings)
  return canvas
}

/** The finished file. Rejects with a message that can be shown as is. */
export function encodeExport(source: HTMLCanvasElement, settings: ExportSettings): Promise<Blob> {
  return new Promise((resolve, reject) => {
    buildExportCanvas(source, settings).toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('The file could not be created. Try a smaller size or another format.'))
        } else if (blob.type !== settings.mimeType) {
          // Browsers silently save a PNG when they cannot write the format.
          reject(new Error('This browser cannot save that format. Choose PNG or JPEG instead.'))
        } else {
          resolve(blob)
        }
      },
      settings.mimeType,
      settings.quality,
    )
  })
}
