/// <reference lib="webworker" />
/** Reduces noise in some rows of a photo. Several of these share a photo (src/utils/denoiseInBands.ts). */
import { loadEngine } from '../engine/engine'
import { denoisePixels, denoiseRadius } from '../utils/denoisePixels'

declare const self: DedicatedWorkerGlobalScope

export interface DenoiseRequest {
  /** The rows to work on and the ones around them */
  pixels: ArrayBuffer
  width: number
  from: number
  to: number
  strength: number
}

export type DenoiseMessage = { rows: number } | { pixels: ArrayBuffer }

/** Rows per step, so that progress shows and the engine needs little memory */
const STEP = 128

async function run({ pixels, width, from, to, strength }: DenoiseRequest): Promise<void> {
  const engine = await loadEngine()
  const post = (message: DenoiseMessage, transfer: Transferable[] = []): void => self.postMessage(message, transfer)
  const radius = denoiseRadius(strength)
  const src = new Uint8ClampedArray(pixels)
  const height = src.length / 4 / width
  const out = new Uint8ClampedArray((to - from) * width * 4)
  for (let row = from; row < to; row += STEP) {
    const end = Math.min(to, row + STEP)
    const top = Math.max(0, row - radius)
    const near = src.subarray(top * width * 4, Math.min(height, end + radius) * width * 4)
    const into = out.subarray((row - from) * width * 4, (end - from) * width * 4)
    if (engine) engine.denoise(near, width, row - top, end - top, strength, into)
    else into.set(denoisePixels(near, width, near.length / 4 / width, strength, row - top, end - top))
    post({ rows: end - row })
  }
  post({ pixels: out.buffer }, [out.buffer])
}

self.onmessage = ({ data }: MessageEvent<DenoiseRequest>) => {
  // An error inside a promise would not reach the page
  run(data).catch((error: unknown) => setTimeout(() => { throw error }))
}
