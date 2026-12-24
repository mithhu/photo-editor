/** "Fix my photo": light, colour and noise without any settings. */
import type { EditState } from '../types'
import { denoiseInBands } from '../utils/denoiseInBands'
import { noiseLevel, noiseOfTiles, type TileNoise } from '../utils/noiseLevel'
import { measureForBatch, renderOrShrink } from './batch'
import { editsForFix, planFix, type Fixes, type FixPlan } from './fixPlan'
import type { Size } from './layout'
import { cloneToCanvas, type PhotoSource } from './retouch'

/** Noise is measured in full-size samples spread over the photo */
const SAMPLE = 128
const COLUMNS = 8
const ROWS = 6
/** Only decides the size of text and frames, and there are none */
const VIEWPORT: Size = { w: 1000, h: 700 }

function measureNoise(photo: HTMLImageElement): number {
  const { naturalWidth: w, naturalHeight: h } = photo
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(SAMPLE, w)
  canvas.height = Math.min(SAMPLE, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const columns = Math.min(COLUMNS, Math.ceil(w / SAMPLE)), rows = Math.min(ROWS, Math.ceil(h / SAMPLE))
  const tiles: TileNoise[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = Math.round(((w - canvas.width) * (column + 0.5)) / columns)
      const y = Math.round(((h - canvas.height) * (row + 0.5)) / rows)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(photo, -x, -y)
      tiles.push(...noiseOfTiles(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height))
    }
  }
  return noiseLevel(tiles)
}

export const planForPhoto = (photo: HTMLImageElement): FixPlan => planFix(measureForBatch(photo), measureNoise(photo))

/** The photo with less noise, for the renderer or the editor */
export async function withoutNoise(photo: PhotoSource, strength: number, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  const canvas = cloneToCanvas(photo)
  const ctx = canvas.getContext('2d')!
  ctx.putImageData(await denoiseInBands(ctx.getImageData(0, 0, canvas.width, canvas.height), strength, { signal }), 0, 0)
  return canvas
}

export interface FixedPhoto {
  canvas: HTMLCanvasElement
  /** The device could not handle the full size */
  limited: boolean
}

export async function fixPhoto(photo: HTMLImageElement, plan: FixPlan, use: Fixes, signal?: AbortSignal): Promise<FixedPhoto> {
  const source = use.noise ? await withoutNoise(photo, plan.noise, signal) : photo
  signal?.throwIfAborted()
  const edits: EditState = editsForFix(plan, use)
  const result = await renderOrShrink({ source, edits, viewport: VIEWPORT })
  // Browsers can hold on to a canvas's memory long after its last use.
  if (source instanceof HTMLCanvasElement) source.width = source.height = 0
  return result
}
