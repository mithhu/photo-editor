import type { Size } from '../render/layout'

/** fill: crop the edges to cover the target. fit: show everything and pad. */
export type FitMode = 'fill' | 'fit'

export interface ExportPlacement {
  /** Part of the source to draw */
  sx: number
  sy: number
  sw: number
  sh: number
  /** Where it goes in the target */
  dx: number
  dy: number
  dw: number
  dh: number
  /** True when source and target have the same shape, so fill and fit agree */
  sameShape: boolean
  /** True when the photo has to be scaled up */
  enlarged: boolean
}

/** Place a photo in a target size without ever distorting it. */
export function computeExportPlacement(source: Size, target: Size, mode: FitMode): ExportPlacement {
  const ratio = source.w / source.h
  // Whole-pixel sizes can miss the exact ratio by under a pixel. That is not a different shape.
  const sameShape = Math.abs(target.h * ratio - target.w) < 1 || Math.abs(target.w / ratio - target.h) < 1
  if (sameShape) {
    return {
      sx: 0, sy: 0, sw: source.w, sh: source.h,
      dx: 0, dy: 0, dw: target.w, dh: target.h,
      sameShape,
      enlarged: target.w > source.w || target.h > source.h,
    }
  }

  if (mode === 'fill') {
    const scale = Math.max(target.w / source.w, target.h / source.h)
    const sw = target.w / scale
    const sh = target.h / scale
    return {
      sx: (source.w - sw) / 2, sy: (source.h - sh) / 2, sw, sh,
      dx: 0, dy: 0, dw: target.w, dh: target.h,
      sameShape,
      enlarged: scale > 1,
    }
  }

  const scale = Math.min(target.w / source.w, target.h / source.h)
  const dw = Math.max(1, Math.round(source.w * scale))
  const dh = Math.max(1, Math.round(source.h * scale))
  return {
    sx: 0, sy: 0, sw: source.w, sh: source.h,
    dx: Math.round((target.w - dw) / 2), dy: Math.round((target.h - dh) / 2), dw, dh,
    sameShape,
    enlarged: scale > 1,
  }
}

export interface CutOff {
  sides: 'left and right' | 'top and bottom'
  /** Part of the photo that is lost, in whole percent (at least 1) */
  percent: number
}

/** What filling the target cuts off the photo, or null if nothing is lost */
export function describeCutOff({ sx, sy, sw, sh }: ExportPlacement, source: Size): CutOff | null {
  if (sx <= 0 && sy <= 0) return null
  const kept = (sw * sh) / (source.w * source.h)
  return { sides: sx > sy ? 'left and right' : 'top and bottom', percent: Math.max(1, Math.round((1 - kept) * 100)) }
}
