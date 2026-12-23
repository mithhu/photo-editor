/** Getting photos in and out of a canvas for tools that replace the whole photo. */
import { getRenderLimits } from '../render/limits'

export function loadPhoto(src: string, errorMessage: string = 'This photo could not be opened'): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(errorMessage))
    img.src = src
  })
}

/** Full-size copy of a photo. Throws rather than silently returning a smaller or blank one. */
export function drawPhoto(img: HTMLImageElement): HTMLCanvasElement {
  const { naturalWidth: w, naturalHeight: h } = img
  const { maxDimension, maxPixels } = getRenderLimits()
  if (w * h > maxPixels || Math.max(w, h) > maxDimension) {
    throw new Error('This photo is too large for this tool on this device. Your photo was not changed.')
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0)
  return canvas
}

/** Lossless, and unlike canvas.toDataURL it does not freeze the page for large photos. */
export async function canvasToDataUrl(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('This device ran out of memory. Your photo was not changed.')
  return blobToDataUrl(blob)
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The new photo could not be read'))
    reader.readAsDataURL(blob)
  })
}
