/** Retouched faces, each with its own resolution, and how they go onto the photo. */
import type { FaceEllipse } from '../utils/faceReshape'
import type { Size } from './layout'

export interface Rect { x: number; y: number; w: number; h: number }

export interface FaceLayer {
  /** Transparent wherever the effects changed nothing */
  canvas: HTMLCanvasElement
  /** For photos with see-through parts: how much of the photo to take away first */
  remove: HTMLCanvasElement | null
  /** Position in the photo, as fractions of its width and height */
  area: Rect
}

/** How far face effects reach from the middle of the face, in face radii */
const REACH = 1.35
/** Ageing also turns the hair above the forehead grey */
const HAIR_REACH = 1.6

/** Part of the photo to work on for one face, in whole photo pixels. `margin` is in photo pixels too. */
export function faceArea(face: FaceEllipse, photo: Size, margin: number, includeHair: boolean): Rect | null {
  const x = Math.max(0, Math.floor(face.cx - face.rx * REACH - margin))
  const y = Math.max(0, Math.floor(face.cy - face.ry * (includeHair ? HAIR_REACH : REACH) - margin))
  const right = Math.min(photo.w, Math.ceil(face.cx + face.rx * REACH + margin))
  const bottom = Math.min(photo.h, Math.ceil(face.cy + face.ry * REACH + margin))
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null
}

/** Draw onto the photo, where the photo spans `photo.w` by `photo.h` units from the origin. */
export function drawFaceLayers(ctx: CanvasRenderingContext2D, layers: FaceLayer[], photo: Size): void {
  for (const { canvas, remove, area } of layers) {
    const at = [area.x * photo.w, area.y * photo.h, area.w * photo.w, area.h * photo.h] as const
    ctx.save()
    if (remove) {
      // Taking away and adding the same share replaces pixels, including how see-through they are.
      ctx.globalCompositeOperation = 'destination-out'
      ctx.drawImage(remove, ...at)
      ctx.globalCompositeOperation = 'lighter'
    }
    ctx.drawImage(canvas, ...at)
    ctx.restore()
  }
}
