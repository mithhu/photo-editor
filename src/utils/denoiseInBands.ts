/** Splits a photo into bands of rows and reduces their noise at the same time, each in its own worker. */
import type { DenoiseMessage, DenoiseRequest } from '../workers/denoiseWorker'
import { denoiseRadius } from './denoisePixels'

/** More would need more memory and hardly be faster on phones, where half of the cores are slow ones */
const MAX_WORKERS = 4
const MIN_ROWS = 256

/** Workers for a big photo on this device */
export const workerCount = (): number => Math.min(MAX_WORKERS, navigator.hardwareConcurrency || 2)

export interface Band {
  /** Rows to change */
  from: number
  to: number
  /** Rows to send, with the neighbours needed at the edges */
  top: number
  bottom: number
}

export function planBands(height: number, radius: number, workers: number): Band[] {
  const count = Math.max(1, Math.min(workers, Math.floor(height / MIN_ROWS)))
  return Array.from({ length: count }, (_, i) => {
    const from = Math.round((height * i) / count), to = Math.round((height * (i + 1)) / count)
    return { from, to, top: Math.max(0, from - radius), bottom: Math.min(height, to + radius) }
  })
}

export interface DenoiseOptions {
  signal?: AbortSignal
  /** From 0 to 1 */
  onProgress?: (fraction: number) => void
}

/** `strength` goes from 0 to 1. See-through pixels stay as they are. */
export async function denoiseInBands(image: ImageData, strength: number, { signal, onProgress }: DenoiseOptions = {}): Promise<ImageData> {
  signal?.throwIfAborted()
  const { width, height } = image
  const result = new ImageData(width, height)
  const bands = planBands(height, denoiseRadius(strength), workerCount())
  const workers: Worker[] = []
  let rows = 0
  let cancel = (): void => undefined

  try {
    const cancelled = new Promise<never>((_, reject) => {
      cancel = () => reject(signal!.reason)
      signal?.addEventListener('abort', cancel)
    })
    await Promise.race([cancelled, Promise.all(bands.map(({ from, to, top, bottom }) => new Promise<void>((resolve, reject) => {
      const worker = new Worker(new URL('../workers/denoiseWorker.ts', import.meta.url), { type: 'module' })
      workers.push(worker)
      worker.onerror = () => reject(new Error('Noise reduction failed. Your photo was not changed.'))
      worker.onmessage = ({ data }: MessageEvent<DenoiseMessage>) => {
        if ('rows' in data) {
          onProgress?.((rows += data.rows) / height)
          return
        }
        result.data.set(new Uint8ClampedArray(data.pixels), from * width * 4)
        resolve()
      }
      const pixels = image.data.slice(top * width * 4, bottom * width * 4).buffer
      const request: DenoiseRequest = { pixels, width, from: from - top, to: to - top, strength }
      worker.postMessage(request, [pixels])
    })))])
  } finally {
    signal?.removeEventListener('abort', cancel)
    workers.forEach((worker) => worker.terminate())
  }
  return result
}
