import type { DetectedFace } from '../types'
import { getFaces } from './beautyPipeline'
import { downloadError } from './downloadError'

export interface FaceBox {
  topLeft: [number, number]
  bottomRight: [number, number]
}

interface CropRegion {
  x: number
  y: number
  w: number
  h: number
}

/** Box around each face, from the hairline to the chin */
export function boxesFromFaces(faces: DetectedFace[]): FaceBox[] {
  return faces.map(({ keypoints }) => {
    const xs = keypoints.map((kp) => kp.x)
    const ys = keypoints.map((kp) => kp.y)
    return { topLeft: [Math.min(...xs), Math.min(...ys)], bottomRight: [Math.max(...xs), Math.max(...ys)] }
  })
}

/** Faces in photo pixels. `cacheKey` identifies the photo, as in getFaces. */
export async function detectFaces(img: HTMLImageElement, cacheKey: string): Promise<FaceBox[]> {
  try {
    return boxesFromFaces(await getFaces(img, cacheKey))
  } catch (err) {
    throw downloadError('The face finder', err)
  }
}

const PORTRAIT_RATIO_3_4: number = 3 / 4

export function computePortraitCrop(
  faces: FaceBox[],
  imageWidth: number,
  imageHeight: number,
  targetRatio: number = PORTRAIT_RATIO_3_4
): CropRegion | null {
  if (!faces?.length) return null

  let minX: number = imageWidth
  let minY: number = imageHeight
  let maxX: number = 0
  let maxY: number = 0

  faces.forEach((f) => {
    const x1: number = f.topLeft[0]
    const y1: number = f.topLeft[1]
    const x2: number = f.bottomRight[0]
    const y2: number = f.bottomRight[1]
    minX = Math.min(minX, x1)
    minY = Math.min(minY, y1)
    maxX = Math.max(maxX, x2)
    maxY = Math.max(maxY, y2)
  })

  const faceW: number = maxX - minX
  const faceH: number = maxY - minY
  const faceCenterX: number = (minX + maxX) / 2

  const headroomRatio: number = 0.5
  const headroom: number = faceH * headroomRatio
  const sidePadding: number = faceW * 0.25

  const cropH: number = Math.max(faceH * 2.2, faceH + headroom + sidePadding)
  const cropW: number = cropH * targetRatio

  let cropX: number = faceCenterX - cropW / 2
  let cropY: number = minY - headroom
  cropY = Math.max(0, cropY)

  if (cropY + cropH > imageHeight) {
    cropY = Math.max(0, imageHeight - cropH)
  }
  if (cropY < 0) cropY = 0

  if (cropX < 0) cropX = 0
  if (cropX + cropW > imageWidth) {
    cropX = Math.max(0, imageWidth - cropW)
  }

  cropX = Math.max(0, Math.min(imageWidth - cropW, cropX))
  cropY = Math.max(0, Math.min(imageHeight - cropH, cropY))
  const finalW: number = Math.min(cropW, imageWidth - cropX)
  const finalH: number = Math.min(cropH, imageHeight - cropY)

  if (finalW <= 0 || finalH <= 0) return null

  return {
    x: cropX / imageWidth,
    y: cropY / imageHeight,
    w: finalW / imageWidth,
    h: finalH / imageHeight,
  }
}
