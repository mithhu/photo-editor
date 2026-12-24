/// <reference lib="webworker" />
/** Reduces noise in some rows of a photo. Several of these share a photo (src/utils/denoiseInBands.ts). */
import { loadEngine } from '../engine/engine'
import { denoiseRows } from '../utils/denoiseRows'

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

async function run({ pixels, width, from, to, strength }: DenoiseRequest): Promise<void> {
  const post = (message: DenoiseMessage, transfer: Transferable[] = []): void => self.postMessage(message, transfer)
  const out = denoiseRows(new Uint8ClampedArray(pixels), width, from, to, strength, await loadEngine(), (rows) => post({ rows }))
  post({ pixels: out.buffer }, [out.buffer])
}

self.onmessage = ({ data }: MessageEvent<DenoiseRequest>) => {
  // An error inside a promise would not reach the page
  run(data).catch((error: unknown) => setTimeout(() => { throw error }))
}
