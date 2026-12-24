/** Applies the edits made on one photo to others. */
import type { EditState, FaceKeypoint, Resize } from '../types'
import {
  detectAndCacheKeypoints, hasActiveAge, hasActiveBeauty, hasActiveEmotion, hasActiveMakeup, hasActiveReshape, runBeautyPipeline,
} from '../utils/beautyPipeline'
import { enhanceTone } from '../utils/autoEnhance'
import { measureCanvas, type PhotoStats } from '../utils/photoStats'
import { getFaceToolsStatus } from '../utils/faceMesh'
import { isDragged } from '../utils/faceStickerPlacement'
import type { FaceLayer } from './faceLayer'
import type { Size } from './layout'
import { getOutputSize, renderImage, type RenderInput, type RenderResult } from './renderImage'
import { RenderError } from './renderError'

const NO_RESIZE: Resize = { width: 0, height: 0, lockAspect: true }

/** The edits without those tied to what is where in the original photo. */
export function editsForBatch(edits: EditState): EditState {
  return {
    ...edits,
    retouch: [],
    brushStrokes: [],
    customCrop: null,
    cropRatio: edits.cropRatio === 'custom' ? 'original' : edits.cropRatio,
    faceStickers: (edits.faceStickers ?? []).map((s) => ({ ...s, photoPosition: undefined, manualX: undefined, manualY: undefined })),
  }
}

/** Plain-English list of what editsForBatch leaves out, or null if nothing. */
export function describeSkippedEdits(edits: EditState): string | null {
  const skipped = [
    edits.retouch?.length > 0 && 'retouching',
    edits.brushStrokes?.length > 0 && 'brush strokes',
    !!edits.customCrop && 'your hand-placed crop',
    edits.faceStickers?.some(isDragged) && 'sticker positions',
  ].filter((s): s is string => !!s)
  return skipped.length > 0 ? `Not copied, as they only fit the original photo: ${skipped.join(', ')}.` : null
}

export interface BatchChoices {
  /** Correct the light and colour of each photo by itself */
  enhance: boolean
  /** Filter for all photos, or 'none' */
  preset: string
  /** Longest side to make larger photos smaller to, or 0 */
  maxSide: number
  format: 'auto' | 'png'
}

export const NO_CHOICES: BatchChoices = { enhance: false, preset: 'none', maxSide: 0, format: 'auto' }

/** The person's edits, plus what was chosen for these photos. Enhance and filters are only offered without edits. */
export function editsForPhoto(edits: EditState, choices: BatchChoices, measure: () => PhotoStats): EditState {
  return {
    ...edits,
    ...(choices.enhance ? enhanceTone(measure()) : {}),
    ...(choices.preset !== 'none' ? { preset: choices.preset, filterStrength: 1 } : {}),
  }
}

/** Resize that brings the longest side down to `maxSide`. Smaller photos stay as they are. */
export function limitSide(photo: Size, resize: Resize, maxSide: number): Resize {
  const size = resize.width > 0 && resize.height > 0 ? { w: resize.width, h: resize.height } : photo
  if (maxSide <= 0 || Math.max(size.w, size.h) <= maxSide) return resize
  return fitResize(size, { width: maxSide, height: maxSide, lockAspect: true })
}

/** Small copy to measure light and colour on */
export function measureForBatch(photo: HTMLImageElement): PhotoStats {
  const fit = Math.min(1, 512 / Math.max(photo.naturalWidth, photo.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(photo.naturalWidth * fit))
  canvas.height = Math.max(1, Math.round(photo.naturalHeight * fit))
  canvas.getContext('2d')!.drawImage(photo, 0, 0, canvas.width, canvas.height)
  return measureCanvas(canvas)
}

/** Largest size with the photo's own shape that fits the Resize tool's dimensions. */
export function fitResize(photo: Size, box: Resize | undefined): Resize {
  if (!box || box.width <= 0 || box.height <= 0) return NO_RESIZE
  const scale = Math.min(box.width / photo.w, box.height / photo.h)
  return {
    ...box,
    width: Math.max(1, Math.round(photo.w * scale)),
    height: Math.max(1, Math.round(photo.h * scale)),
  }
}

/** Download name with the right extension. Adds the result to `taken` to avoid repeats. */
export function batchFileName(original: string, type: string, taken: Set<string>, prefix: string = 'edited'): string {
  const base = `${prefix}-${original.replace(/\.[^.]+$/, '')}`
  const extension = type === 'image/png' ? 'png' : 'jpg'
  let name = `${base}.${extension}`
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n}).${extension}`
  taken.add(name.toLowerCase())
  return name
}

/** True if any pixel is see-through. Pass RGBA data. */
export function hasTransparentPixels(rgba: Uint8ClampedArray): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 250) return true
  return false
}

function isTransparent(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d')!
  // The outermost pixels can be partly covered when a crop is not a whole number of pixels.
  const edge = canvas.width > 2 && canvas.height > 2 ? 1 : 0
  const width = canvas.width - edge * 2
  const bottom = canvas.height - edge
  // Read in strips: a whole large photo at once would need hundreds of megabytes.
  for (let y = edge; y < bottom; y += 256) {
    if (hasTransparentPixels(ctx.getImageData(edge, y, width, Math.min(256, bottom - y)).data)) return true
  }
  return false
}

export async function encodeBatchImage(canvas: HTMLCanvasElement, format: BatchChoices['format'] | 'jpeg' = 'auto'): Promise<Blob> {
  const type = format === 'png' || (format === 'auto' && isTransparent(canvas)) ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92))
  if (!blob) throw new Error('Could not save this photo. It may be too large for this device')
  return blob
}

/** For photos whose full size is too much for the graphics card */
const SMALLER_SCALE = 0.5

/** Renders at half size when the full size is too much for the device */
export async function renderOrShrink(input: RenderInput): Promise<RenderResult> {
  try {
    return await renderImage(input)
  } catch (err) {
    if (!(err instanceof RenderError) || !err.smallerHelps) throw err
    return { ...await renderImage({ ...input, options: { scale: SMALLER_SCALE } }), limited: true }
  }
}

export interface BatchRender {
  canvas: HTMLCanvasElement
  /** Something to tell people about this photo, such as a missing face */
  note: string | null
}

/** Render one photo. `edits` must come from editsForBatch. */
export async function renderForBatch(photo: HTMLImageElement, edits: EditState, viewport: Size, maxSide: number = 0): Promise<BatchRender> {
  const { beauty, faceReshape, makeup, emotion, ageTransform } = edits
  const hasFaceEffects = hasActiveBeauty(beauty) || hasActiveReshape(faceReshape) || hasActiveMakeup(makeup)
    || hasActiveEmotion(emotion) || hasActiveAge(ageTransform)
  const hasStickers = edits.faceStickers.length > 0
  const notes: string[] = []
  let faceKeypoints: FaceKeypoint[] | null = null
  let faceLayers: FaceLayer[] | null = null

  if (hasFaceEffects || hasStickers) {
    const skipped = [hasFaceEffects && 'face effects', hasStickers && 'face stickers'].filter(Boolean).join(' and ')
    try {
      faceKeypoints = await detectAndCacheKeypoints(photo)
      if (!faceKeypoints) {
        notes.push(`No face found, so ${skipped} were left out`)
      } else if (hasFaceEffects) {
        faceLayers = await runBeautyPipeline(photo, photo.src, beauty, faceReshape, makeup, emotion, ageTransform)
      }
    } catch (err) {
      console.warn('[Batch]', err)
      notes.push(getFaceToolsStatus() === 'failed' ? `Face tools could not load, so ${skipped} were left out` : 'Face effects failed and were left out')
    }
  }

  const size: Size = { w: photo.naturalWidth, h: photo.naturalHeight }
  const unsized = getOutputSize(size, { ...edits, resize: NO_RESIZE }, viewport)
  const shape: Size = { w: unsized.width, h: unsized.height }
  const { canvas, limited } = await renderOrShrink({
    source: photo,
    edits: {
      ...edits,
      resize: limitSide(shape, fitResize(shape, edits.resize), maxSide),
      // Without a face, stickers would all land in the middle of the photo.
      faceStickers: faceKeypoints ? edits.faceStickers : [],
    },
    viewport,
    beauty: faceLayers,
    faceKeypoints,
  })
  if (limited) notes.push('Made smaller to fit what this device can handle')
  return { canvas, note: notes.length > 0 ? notes.join('. ') : null }
}
