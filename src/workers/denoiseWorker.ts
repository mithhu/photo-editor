/// <reference lib="webworker" />
/** Runs noise reduction away from the page, which it would freeze for seconds on a large photo. */
import { denoisePixels } from '../utils/denoisePixels'

declare const self: DedicatedWorkerGlobalScope

export interface DenoiseRequest {
  pixels: ArrayBuffer
  width: number
  height: number
  strength: number
}

export type DenoiseMessage = { percent: number } | { pixels: ArrayBuffer }

self.onmessage = ({ data }: MessageEvent<DenoiseRequest>) => {
  const post = (message: DenoiseMessage, transfer: Transferable[] = []): void => self.postMessage(message, transfer)
  let shown = 0
  const result = denoisePixels(new Uint8ClampedArray(data.pixels), data.width, data.height, data.strength, (row) => {
    const percent = Math.floor((row / data.height) * 100)
    if (percent > shown) post({ percent: shown = percent })
  })
  const buffer = result.buffer as ArrayBuffer
  post({ pixels: buffer }, [buffer])
}
