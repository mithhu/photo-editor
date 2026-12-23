/**
 * Combined beauty pipeline: single face detection, then beauty + reshape + makeup.
 * Works on the area around each face, so faces keep their detail in large photos,
 * and returns only the pixels that changed, to be drawn over the photo.
 * Caches face detection results so slider tweaks skip the expensive detection.
 */

import type { BeautySettings, ReshapeSettings, MakeupSettings, DetectedFace, EmotionSettings, AgeTransformSettings, FaceKeypoint } from '../types'
import { detectFaceLandmarks } from './faceMesh'
import { faceTiles, mergeFaces, type Tile } from './faceTiles'
import { applyBeautyToImageData } from './beautyFilters'
import { applyMakeupToCanvas } from './virtualMakeup'
import { TUNED_SIZE, type EffectScale } from './effectScale'
import { applyReshapeToImageData, computeFaceEllipse } from './faceReshape'
import { maskMargin, writeChangeMask } from '../render/changeMask'
import { drawFaceLayers, faceArea, type FaceLayer } from '../render/faceLayer'
import type { Size } from '../render/layout'
import { sourceSize, type PhotoSource } from '../render/retouch'

export function hasActiveBeauty(beauty: BeautySettings | null | undefined): boolean {
  return !!(beauty && (beauty.smooth > 0 || beauty.blemish > 0 || beauty.evenness > 0 || beauty.brightenEyes > 0 || beauty.teethWhiten > 0))
}

export function hasActiveReshape(reshape: ReshapeSettings | null | undefined): boolean {
  return !!(reshape && (reshape.slimFace > 0 || reshape.biggerEyes > 0 || reshape.noseSlim > 0 || reshape.jawline > 0))
}

export function hasActiveMakeup(makeup: MakeupSettings | null | undefined): boolean {
  return !!(makeup && (makeup.lipstick?.opacity > 0 || makeup.blush?.opacity > 0 || makeup.eyeliner?.opacity > 0 || makeup.eyeshadow?.opacity > 0))
}

export function hasActiveEmotion(emotion: EmotionSettings | null | undefined): boolean {
  return !!(emotion && emotion.type !== 'none' && emotion.intensity > 0)
}

export function hasActiveAge(age: AgeTransformSettings | null | undefined): boolean {
  return !!(age && age.offset !== 0 && age.intensity > 0)
}

/** Hair turns grey from +20 years on, and is kept out of the smoothing that makes a face younger */
const needsHair = (age: AgeTransformSettings | null): boolean => !!age && (age.offset > 20 || age.offset < 0)

/** Longest side of the area worked on for one face. Larger is slower but sharper. */
const MAX_FACE_DIM = 1536
/** Longest side at which parts of a photo are searched for small faces */
const TILE_SIZE = 640
/** Blush fades out well past the cheeks; in pixels of the reduced photo */
const BLUSH_MARGIN = 30
/** Enough for the open photo plus the one a batch is working on */
const MAX_CACHED_PHOTOS = 3

interface CachedFaces {
  size: Size
  /** In pixels of a photo with that size */
  faces: Promise<DetectedFace[]>
}

const faceCache = new Map<string, CachedFaces>()

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  return canvas
}

/** Pixels per photo pixel at the size used for detection, which effects are tuned for */
const reducedScale = ({ w, h }: Size): number => Math.min(1, TUNED_SIZE / Math.max(w, h))

async function findFacesIn(source: PhotoSource, part: Tile, maxSize: number): Promise<DetectedFace[]> {
  const scale = Math.min(1, maxSize / Math.max(part.w, part.h))
  const canvas = createCanvas(part.w * scale, part.h * scale)
  const ctx = canvas.getContext('2d')!
  // See-through areas would be black, which hides faces from the model.
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, part.x, part.y, part.w, part.h, 0, 0, canvas.width, canvas.height)
  const faces = await detectFaceLandmarks(canvas)
  return faces.map((face) => scaleFace(face, part.w / canvas.width, part.h / canvas.height, part.x, part.y))
}

async function findFaces(source: PhotoSource, size: Size): Promise<DetectedFace[]> {
  const faces = await findFacesIn(source, { x: 0, y: 0, ...size }, TUNED_SIZE)
  if (faces.length > 0) return faces
  const found: { face: DetectedFace; tile: Tile }[] = []
  for (const tile of faceTiles(size.w, size.h)) {
    // The model runs on the page itself: let clicks and drawing through in between
    await new Promise((resolve) => setTimeout(resolve, 0))
    for (const face of await findFacesIn(source, tile, TILE_SIZE)) found.push({ face, tile })
  }
  return mergeFaces(found)
}

function scaleFace(face: DetectedFace, x: number, y: number, dx = 0, dy = 0): DetectedFace {
  return { keypoints: face.keypoints.map((kp) => ({ ...kp, x: kp.x * x + dx, y: kp.y * y + dy })) }
}

/**
 * Faces in photo pixels, empty if there are none. Rejects if the face model cannot run.
 * `cacheKey` identifies the photo; retouched versions of one photo share it.
 */
export async function getFaces(source: PhotoSource, cacheKey: string): Promise<DetectedFace[]> {
  const size = sourceSize(source)
  let entry = faceCache.get(cacheKey)
  if (!entry) {
    entry = { size, faces: findFaces(source, size) }
    faceCache.set(cacheKey, entry)
    if (faceCache.size > MAX_CACHED_PHOTOS) faceCache.delete(faceCache.keys().next().value!)
    const added = entry
    added.faces.catch(() => { if (faceCache.get(cacheKey) === added) faceCache.delete(cacheKey) })
  }
  const faces = await entry.faces
  // A retouched copy can be smaller than the photo itself.
  const x = size.w / entry.size.w, y = size.h / entry.size.h
  return x === 1 && y === 1 ? faces : faces.map((face) => scaleFace(face, x, y))
}

interface FaceEffects {
  beauty: BeautySettings | null
  reshape: ReshapeSettings | null
  makeup: MakeupSettings | null
  emotion: EmotionSettings | null
  age: AgeTransformSettings | null
}

/** Makeup is painted on top and would otherwise also color what is see-through. */
function keepAlpha(ctx: CanvasRenderingContext2D, before: ImageData): void {
  const { width, height } = before
  const image = ctx.getImageData(0, 0, width, height)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = before.data[i]
  ctx.putImageData(image, 0, 0)
}

async function retouchFace(photo: PhotoSource, size: Size, done: FaceLayer[], face: DetectedFace, effects: FaceEffects): Promise<FaceLayer | null> {
  const ellipse = computeFaceEllipse(face.keypoints)
  if (!ellipse) return null
  const reduced = reducedScale(size)
  const tuned = { photoWidth: Math.round(size.w * reduced), photoHeight: Math.round(size.h * reduced) }
  const margin = maskMargin({ ...tuned, unit: 1 }) + (effects.makeup ? BLUSH_MARGIN : 0)
  const area = faceArea(ellipse, size, margin / reduced, needsHair(effects.age))
  if (!area) return null

  const fit = Math.min(1, MAX_FACE_DIM / Math.max(area.w, area.h))
  const canvas = createCanvas(area.w * fit, area.h * fit)
  const { width, height } = canvas
  const scale: EffectScale = { ...tuned, unit: fit / reduced }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(photo, area.x, area.y, area.w, area.h, 0, 0, width, height)
  if (done.length > 0) {
    // Faces close together overlap: carry on from the ones already changed.
    ctx.save()
    ctx.setTransform(width / area.w, 0, 0, height / area.h, -area.x * width / area.w, -area.y * height / area.h)
    drawFaceLayers(ctx, done, size)
    ctx.restore()
  }
  const kp = scaleFace(face, width / area.w, height / area.h, -area.x * width / area.w, -area.y * height / area.h).keypoints
  const before = ctx.getImageData(0, 0, width, height)

  if (effects.beauty) {
    const image = ctx.getImageData(0, 0, width, height)
    applyBeautyToImageData(image, kp, effects.beauty, scale)
    ctx.putImageData(image, 0, 0)
  }
  if (effects.reshape) {
    ctx.putImageData(applyReshapeToImageData(ctx.getImageData(0, 0, width, height), kp, effects.reshape), 0, 0)
  }
  if (effects.makeup) {
    const bare = ctx.getImageData(0, 0, width, height)
    applyMakeupToCanvas(canvas, kp, effects.makeup, scale)
    keepAlpha(ctx, bare)
  }
  const replaceWith = (result: HTMLCanvasElement | null): void => {
    if (!result) return
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(result, 0, 0)
  }
  if (effects.emotion) {
    const { applyEmotionTransform } = await import('./emotionTransform')
    replaceWith(applyEmotionTransform(canvas, kp, effects.emotion.type, effects.emotion.intensity))
  }
  if (effects.age) {
    const { applyAgeTransform } = await import('./ageTransform')
    replaceWith(applyAgeTransform(canvas, kp, effects.age, scale))
  }

  const after = ctx.getImageData(0, 0, width, height)
  const removed = writeChangeMask(before.data, after.data, width, height, scale)
  ctx.putImageData(after, 0, 0)
  let remove: HTMLCanvasElement | null = null
  if (removed) {
    remove = createCanvas(width, height)
    const pixels = new ImageData(width, height)
    pixels.data.set(removed)
    remove.getContext('2d')!.putImageData(pixels, 0, 0)
  }
  return { canvas, remove, area: { x: area.x / size.w, y: area.y / size.h, w: area.w / size.w, h: area.h / size.h } }
}

/** One layer per changed face, to be drawn in order. Null without effects or faces; rejects if the face model cannot run. */
export async function runBeautyPipeline(
  source: PhotoSource,
  /** Identifies the photo; retouched versions of one photo share detected faces */
  cacheKey: string,
  beautySettings: BeautySettings,
  reshapeSettings: ReshapeSettings,
  makeupSettings: MakeupSettings,
  emotionSettings?: EmotionSettings | null,
  ageSettings?: AgeTransformSettings | null
): Promise<FaceLayer[] | null> {
  const effects: FaceEffects = {
    beauty: hasActiveBeauty(beautySettings) ? beautySettings : null,
    reshape: hasActiveReshape(reshapeSettings) ? reshapeSettings : null,
    makeup: hasActiveMakeup(makeupSettings) ? makeupSettings : null,
    emotion: hasActiveEmotion(emotionSettings) ? emotionSettings ?? null : null,
    age: hasActiveAge(ageSettings) ? ageSettings ?? null : null,
  }
  if (Object.values(effects).every((e) => e === null)) return null

  const size = sourceSize(source)
  if (size.w === 0 || size.h === 0) return null

  const layers: FaceLayer[] = []
  for (const face of await getFaces(source, cacheKey)) {
    const layer = await retouchFace(source, size, layers, face, effects)
    if (layer) layers.push(layer)
  }
  return layers.length > 0 ? layers : null
}

export function invalidateFaceCache(): void {
  faceCache.clear()
}

/** Landmarks of the first face in photo pixels, or null without one. Rejects if the face model cannot run. */
export async function detectAndCacheKeypoints(imageElement: HTMLImageElement): Promise<FaceKeypoint[] | null> {
  if (!imageElement.naturalWidth || !imageElement.naturalHeight) return null
  const faces = await getFaces(imageElement, imageElement.src)
  return faces[0]?.keypoints ?? null
}
