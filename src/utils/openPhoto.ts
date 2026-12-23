import type { Size } from '../render/layout'
import { getRenderLimits } from '../render/limits'

export const MAX_FILE_SIZE = 20 * 1024 * 1024
export const MAX_DIMENSION = 8192

export interface OpenedPhoto {
  /** The file itself, or a smaller copy */
  blob: Blob
  /** Something to tell people, such as that the photo was made smaller */
  note: string | null
}

type Family = 'heic' | 'image' | 'unknown' | 'other'

const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']

/** What a file is, from its type, its name and its first bytes. HEIC files often come without a type. */
export function photoFamily(type: string, name: string, head: Uint8Array): Family {
  const ascii = String.fromCharCode(...head.slice(4, 12))
  if (ascii.startsWith('ftyp') && HEIC_BRANDS.includes(ascii.slice(4))) return 'heic'
  if (/^image\/hei[cf]/.test(type) || (!type && /\.hei[cf]$/i.test(name))) return 'heic'
  if (type.startsWith('image/')) return 'image'
  return type ? 'other' : 'unknown'
}

/** Size to open a photo at: its own, or the largest that fits both limits */
export function fitPhoto(size: Size, maxDimension: number, maxPixels: number): Size {
  if (Math.max(size.w, size.h) <= maxDimension) return size
  const scale = Math.min(maxDimension / Math.max(size.w, size.h), Math.sqrt(maxPixels / (size.w * size.h)))
  return { w: Math.max(1, Math.floor(size.w * scale)), h: Math.max(1, Math.floor(size.h * scale)) }
}

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Not a readable image'))
    img.src = src
  })
}

function hasTransparency(img: HTMLImageElement): boolean {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0, 256, 256)
  const { data } = ctx.getImageData(0, 0, 256, 256)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

async function makeSmaller(img: HTMLImageElement, size: Size, type: string): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = size.w
  canvas.height = size.h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This photo is too large for this device.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, size.w, size.h)
  const output = type !== 'image/jpeg' && hasTransparency(img) ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, output, 0.95))
  canvas.width = canvas.height = 0
  if (!blob) throw new Error('This photo is too large for this device.')
  return blob
}

/**
 * Check a file someone picked, dropped or pasted. Throws an Error with a message
 * for them if it can't be opened. Photos over the size limit are made smaller.
 */
export async function openPhoto(file: File): Promise<OpenedPhoto> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer().catch(() => {
    throw new Error('This file could not be read. Please try again.')
  }))
  const family = photoFamily(file.type, file.name, head)
  if (family === 'other') throw new Error('This is not a photo. Use JPG, PNG or WebP.')
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`This file is too large (${formatSize(file.size)}). The limit is ${MAX_FILE_SIZE / (1024 * 1024)} MB.`)
  }

  const url = URL.createObjectURL(file)
  try {
    const img = await decode(url).catch(() => {
      throw new Error(family === 'heic'
        ? 'This browser can’t open HEIC photos. Use Safari, or save the photo as JPG first.'
        : 'This file can’t be opened. It may be damaged, or a kind of image this browser doesn’t support.')
    })
    const size = { w: img.naturalWidth, h: img.naturalHeight }
    if (!size.w || !size.h) throw new Error('This image has no size, so it can’t be edited.')
    const fitted = fitPhoto(size, MAX_DIMENSION, getRenderLimits().maxPixels)
    // Without a type, a HEIC photo would be stored as an unknown kind of file
    if (fitted === size) return { blob: file.type || family !== 'heic' ? file : new Blob([file], { type: 'image/heic' }), note: null }
    return {
      blob: await makeSmaller(img, fitted, file.type),
      note: `This photo was too large to edit (${size.w} × ${size.h}), so it was opened at ${fitted.w} × ${fitted.h}. Your original file is unchanged.`,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the photo'))
    reader.readAsDataURL(blob)
  })
}
