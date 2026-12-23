import type { ObjectDetection } from '@tensorflow-models/coco-ssd'
import { detectFaces, type FaceBox } from './faceCrop'

const isDev: boolean = typeof window !== 'undefined' && window.location.hostname === 'localhost'

interface Prediction {
  bbox: [number, number, number, number]
  class: string
  score: number
}

interface CropRegion {
  x: number
  y: number
  w: number
  h: number
}

let loading: Promise<ObjectDetection> | null = null

function loadModel(): Promise<ObjectDetection> {
  if (!loading) {
    loading = (async () => {
      const tf = await import('@tensorflow/tfjs')
      await tf.ready()
      const cocoSsd = await import('@tensorflow-models/coco-ssd')
      return cocoSsd.load(isDev
        ? { modelUrl: '/proxy-tfjs-models/tfjs-models/savedmodel/ssdlite_mobilenet_v2/model.json' }
        : undefined)
    })()
    // Try again next time
    loading.catch(() => { loading = null })
  }
  return loading
}

/** Subjects in the photo. Without the object finder, faces are used if there are any. */
export async function detectSubjects(img: HTMLImageElement, cacheKey: string): Promise<{ predictions: Prediction[]; facesOnly: boolean }> {
  let model: ObjectDetection
  try {
    model = await loadModel()
  } catch (err) {
    console.warn('[SmartCrop] Could not load the object finder:', err)
    const faces = await detectFaces(img, cacheKey).catch(() => [])
    if (faces.length === 0) {
      throw new Error('The object finder could not be downloaded. Check your connection and try again.')
    }
    return { predictions: faces.map(boxAroundPerson), facesOnly: true }
  }
  return { predictions: await model.detect(img), facesOnly: false }
}

/** A face alone is a very tight crop, so include hair and shoulders. */
function boxAroundPerson({ topLeft: [x1, y1], bottomRight: [x2, y2] }: FaceBox): Prediction {
  const w = x2 - x1, h = y2 - y1
  return { bbox: [x1 - w, y1 - h * 0.6, w * 3, h * 3], class: 'person', score: 1 }
}

export function computeSmartCrop(
  predictions: Prediction[],
  imageWidth: number,
  imageHeight: number,
  targetRatio: number | null = null
): CropRegion | null {
  if (!predictions.length) return null

  let minX: number = imageWidth, minY: number = imageHeight, maxX: number = 0, maxY: number = 0

  predictions.forEach((pred) => {
    const [x, y, w, h] = pred.bbox
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x + w)
    maxY = Math.max(maxY, y + h)
  })

  const padX: number = (maxX - minX) * 0.15
  const padY: number = (maxY - minY) * 0.15
  minX = Math.max(0, minX - padX)
  minY = Math.max(0, minY - padY)
  maxX = Math.min(imageWidth, maxX + padX)
  maxY = Math.min(imageHeight, maxY + padY)

  let cropW: number = maxX - minX
  let cropH: number = maxY - minY

  if (targetRatio) {
    const currentRatio: number = cropW / cropH
    if (currentRatio > targetRatio) {
      cropH = cropW / targetRatio
      const centerY: number = (minY + maxY) / 2
      minY = Math.max(0, centerY - cropH / 2)
      maxY = Math.min(imageHeight, minY + cropH)
    } else {
      cropW = cropH * targetRatio
      const centerX: number = (minX + maxX) / 2
      minX = Math.max(0, centerX - cropW / 2)
      maxX = Math.min(imageWidth, minX + cropW)
    }
  }

  return {
    x: minX / imageWidth,
    y: minY / imageHeight,
    w: (maxX - minX) / imageWidth,
    h: (maxY - minY) / imageHeight,
  }
}
