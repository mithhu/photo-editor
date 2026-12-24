/// <reference lib="webworker" />
/**
 * Web Worker for heavy pixel processing that cannot run on the GPU.
 * Handles: Oil Paint (histogram-based), Glitch (random displacement), LUTs.
 * All other effects have been moved to the WebGL pipeline.
 */

import { loadEngine } from '../engine/engine'
import { applyLUT } from '../utils/lutApply'
import type { ParsedLUT } from '../utils/lutParser'

declare const self: DedicatedWorkerGlobalScope

interface WorkerParams {
  glitch?: number
  oilPaint?: number
  lut?: ParsedLUT | null
  effectScale?: number
}

interface WorkerMessage {
  type: string
  id: number
  data: ArrayBuffer
  width: number
  height: number
  params: WorkerParams
}

async function run(e: MessageEvent<WorkerMessage>): Promise<void> {
  const { type, id, data, width, height, params } = e.data

  if (type === 'processPixels') {
    const d = new Uint8ClampedArray(data)
    const { glitch, oilPaint, lut } = params
    const scale: number = params.effectScale || 1

    // LUT
    if (lut) applyLUT(d, lut, await loadEngine())

    // Glitch effect
    const glitchAmt: number = glitch || 0
    if (glitchAmt > 0) {
      const intensity: number = glitchAmt / 100
      const src = new Uint8ClampedArray(d)
      const w = width, h = height
      const numSlices: number = Math.floor(2 + intensity * 20)
      let seed: number = 48271 // fixed, so preview and export glitch the same way
      const rand = (): number => { seed = (seed * 16807 + 0) % 2147483647; return seed / 2147483647 }

      for (let s = 0; s < numSlices; s++) {
        // Positions are picked in preview pixels, then scaled, so every size matches.
        const sliceY: number = Math.round(Math.floor((rand() * h) / scale) * scale)
        const sliceH: number = Math.max(1, Math.round(Math.floor(1 + rand() * intensity * 30) * scale))
        const offset: number = Math.round(Math.floor(((rand() - 0.5) * intensity * w * 0.3) / scale) * scale)

        for (let dy = 0; dy < sliceH && sliceY + dy < h; dy++) {
          const y = sliceY + dy
          for (let x = 0; x < w; x++) {
            const di = (y * w + x) * 4
            const sx = Math.max(0, Math.min(w - 1, x + offset))
            const si = (y * w + sx) * 4
            d[di] = src[si]
            d[di + 1] = src[di + 1]
            d[di + 2] = src[si + 2]
          }
        }
      }

      if (intensity > 0.3) {
        const channelShift: number = Math.round(Math.floor(intensity * 8) * scale)
        const line = Math.max(1, Math.round(scale))
        for (let previewY = 0; previewY * scale < h; previewY += Math.floor(3 + rand() * 10)) {
          const top = Math.round(previewY * scale)
          for (let y = top; y < Math.min(h, top + line); y++) {
            for (let x = 0; x < w; x++) {
              const rx: number = Math.min(w - 1, x + channelShift)
              d[(y * w + x) * 4] = src[(y * w + rx) * 4]
            }
          }
        }
      }
    }

    // Oil Paint effect
    const oilRadius: number = oilPaint || 0
    if (oilRadius > 0) {
      const src = new Uint8ClampedArray(d)
      const w = width, h = height
      // Sample the same number of points at any size, spread over the scaled radius.
      const step: number = Math.max(1, Math.round(scale))
      const r: number = Math.max(1, Math.round(Math.min(oilRadius, 5) * Math.max(scale / step, 0.5))) * step
      const levels = 20

      const bins = new Uint32Array(levels)
      const binR = new Float32Array(levels)
      const binG = new Float32Array(levels)
      const binB = new Float32Array(levels)

      for (let y = r; y < h - r; y++) {
        for (let x = r; x < w - r; x++) {
          bins.fill(0); binR.fill(0); binG.fill(0); binB.fill(0)

          for (let dy = -r; dy <= r; dy += step) {
            for (let dx = -r; dx <= r; dx += step) {
              const si = ((y + dy) * w + (x + dx)) * 4
              const intns: number = Math.floor(((src[si] + src[si + 1] + src[si + 2]) / 3) * levels / 256)
              const bin: number = Math.min(levels - 1, intns)
              bins[bin]++
              binR[bin] += src[si]
              binG[bin] += src[si + 1]
              binB[bin] += src[si + 2]
            }
          }

          let maxBin = 0, maxCount = 0
          for (let b = 0; b < levels; b++) {
            if (bins[b] > maxCount) { maxCount = bins[b]; maxBin = b }
          }

          const di = (y * w + x) * 4
          if (maxCount > 0) {
            d[di] = Math.round(binR[maxBin] / maxCount)
            d[di + 1] = Math.round(binG[maxBin] / maxCount)
            d[di + 2] = Math.round(binB[maxBin] / maxCount)
          }
        }
      }
    }

    self.postMessage({ type: 'pixelsProcessed', id, data: d.buffer, width, height }, [d.buffer])
  }
}

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
  // An error inside a promise would not reach the page
  run(e).catch((error: unknown) => setTimeout(() => { throw error }))
}
