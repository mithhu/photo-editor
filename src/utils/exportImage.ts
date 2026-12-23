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

function drawWatermark(ctx: CanvasRenderingContext2D, { text, position, opacity }: WatermarkOptions): void {
  const { width, height } = ctx.canvas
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

export function buildExportCanvas(source: HTMLCanvasElement, settings: ExportSettings): HTMLCanvasElement {
  const { size, fitMode, mimeType, watermark } = settings
  const canvas = document.createElement('canvas')
  canvas.width = size.w
  canvas.height = size.h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This device ran out of memory for an image this large. Try a smaller size.')
  if (mimeType === 'image/jpeg') {
    // JPEG has no transparency, and browsers would turn see-through areas black.
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.w, size.h)
  }
  const p = computeExportPlacement({ w: source.width, h: source.height }, size, fitMode)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh)
  if (watermark?.text) drawWatermark(ctx, watermark)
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
