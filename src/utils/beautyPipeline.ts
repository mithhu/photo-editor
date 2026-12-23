/**
 * Combined beauty pipeline: single face detection, then beauty + reshape + makeup.
 * Processes at a capped resolution and returns only the pixels that changed, to
 * be drawn over the full-size photo.
 * Caches face detection results so slider tweaks skip the expensive TF.js inference.
 */

import type { BeautySettings, ReshapeSettings, MakeupSettings, DetectedFace, EmotionSettings, AgeTransformSettings, FaceKeypoint } from '../types'
import { detectFaceLandmarks } from './faceMesh'
import { applyBeautyToImageData } from './beautyFilters'
import { applyReshapeToImageData } from './faceReshape'
import { applyMakeupToCanvas } from './virtualMakeup'
import { writeChangeMask } from '../render/changeMask'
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

const MAX_DIM = 1024
/** Enough for the open photo plus the one a batch is working on */
const MAX_CACHED_PHOTOS = 3

const faceCache = new Map<string, DetectedFace[]>()

interface PipelineResult {
  /** Transparent wherever the effects changed nothing */
  canvas: HTMLCanvasElement
  width: number
  height: number
}

function drawReduced(source: PhotoSource, maxDim: number): HTMLCanvasElement {
  const { w, h } = sourceSize(source)
  const scale = Math.min(1, maxDim / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Landmarks in `canvas` pixels. Retouched versions of one photo share a cacheKey. */
async function getFaces(canvas: HTMLCanvasElement, cacheKey: string): Promise<DetectedFace[]> {
  const key = `${canvas.width}x${canvas.height}:${cacheKey}`
  const cached = faceCache.get(key)
  if (cached) return cached
  const faces = await detectFaceLandmarks(canvas)
  if (faces.length > 0) {
    faceCache.set(key, faces)
    if (faceCache.size > MAX_CACHED_PHOTOS) faceCache.delete(faceCache.keys().next().value!)
  }
  return faces
}

export async function runBeautyPipeline(
  source: PhotoSource,
  /** Identifies the photo; retouched versions of one photo share detected faces */
  cacheKey: string,
  beautySettings: BeautySettings,
  reshapeSettings: ReshapeSettings,
  makeupSettings: MakeupSettings,
  emotionSettings?: EmotionSettings | null,
  ageSettings?: AgeTransformSettings | null,
  maxDim = MAX_DIM
): Promise<PipelineResult | null> {
  const doBeauty = hasActiveBeauty(beautySettings)
  const doReshape = hasActiveReshape(reshapeSettings)
  const doMakeup = hasActiveMakeup(makeupSettings)
  const doEmotion = hasActiveEmotion(emotionSettings)
  const doAge = hasActiveAge(ageSettings)

  if (!doBeauty && !doReshape && !doMakeup && !doEmotion && !doAge) return null

  const { w: width, h: height } = sourceSize(source)
  if (width === 0 || height === 0) return null

  const workCanvas = drawReduced(source, maxDim)
  const { width: procW, height: procH } = workCanvas
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true })!

  const faces = await getFaces(workCanvas, cacheKey)
  if (!faces.length) {
    console.warn('[Beauty] No faces detected')
    return null
  }

  const before = ctx.getImageData(0, 0, procW, procH)

  for (const face of faces) {
    const kp = face.keypoints

    if (doBeauty) {
      const imageData = ctx.getImageData(0, 0, procW, procH)
      applyBeautyToImageData(imageData, kp, beautySettings)
      ctx.putImageData(imageData, 0, 0)
    }

    if (doReshape) {
      const srcData = ctx.getImageData(0, 0, procW, procH)
      const dstData = applyReshapeToImageData(srcData, kp, reshapeSettings)
      ctx.putImageData(dstData, 0, 0)
    }

    if (doMakeup) {
      applyMakeupToCanvas(workCanvas, kp, makeupSettings)
    }

    if (doEmotion && emotionSettings) {
      const { applyEmotionTransform } = await import('./emotionTransform')
      const emotionResult = applyEmotionTransform(workCanvas, kp, emotionSettings.type, emotionSettings.intensity)
      if (emotionResult) {
        ctx.clearRect(0, 0, procW, procH)
        ctx.drawImage(emotionResult, 0, 0)
      }
    }

    if (doAge && ageSettings) {
      const { applyAgeTransform } = await import('./ageTransform')
      const ageResult = applyAgeTransform(workCanvas, kp, ageSettings)
      if (ageResult) {
        ctx.clearRect(0, 0, procW, procH)
        ctx.drawImage(ageResult, 0, 0)
      }
    }
  }

  const after = ctx.getImageData(0, 0, procW, procH)
  writeChangeMask(before.data, after.data, procW, procH)
  ctx.putImageData(after, 0, 0)

  return { canvas: workCanvas, width: procW, height: procH }
}

export function invalidateFaceCache(): void {
  faceCache.clear()
}

/** Landmarks of the first face, in photo pixels */
export async function detectAndCacheKeypoints(
  imageElement: HTMLImageElement
): Promise<FaceKeypoint[] | null> {
  const w = imageElement.naturalWidth
  const h = imageElement.naturalHeight
  if (!w || !h) return null

  const canvas = drawReduced(imageElement, MAX_DIM)
  const faces = await getFaces(canvas, imageElement.src)
  if (!faces.length) return null
  return faces[0].keypoints.map((kp) => ({
    ...kp,
    x: (kp.x / canvas.width) * w,
    y: (kp.y / canvas.height) * h,
  }))
}
