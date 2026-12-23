/// <reference lib="webworker" />
/**
 * Web Worker for heavy pixel processing that cannot run on the GPU.
 * Handles: Oil Paint (histogram-based), Glitch (random displacement), LUT 3D (trilinear).
 * All other effects have been moved to the WebGL pipeline.
 */

declare const self: DedicatedWorkerGlobalScope

interface LUT3D {
  data: number[]
  size: number
}

interface WorkerParams {
  glitch?: number
  oilPaint?: number
  lut?: LUT3D | null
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

const clamp = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v))

function applyLUT3D(d: Uint8ClampedArray, lut: LUT3D): void {
  if (!lut || !lut.data) return
  const size: number = lut.size
  const lutData: number[] = lut.data
  const sm1: number = size - 1

  for (let i = 0; i < d.length; i += 4) {
    const rIdx: number = (d[i] / 255) * sm1
    const gIdx: number = (d[i + 1] / 255) * sm1
    const bIdx: number = (d[i + 2] / 255) * sm1

    const r0 = Math.floor(rIdx), r1 = Math.min(r0 + 1, sm1), rf = rIdx - r0
    const g0 = Math.floor(gIdx), g1 = Math.min(g0 + 1, sm1), gf = gIdx - g0
    const b0 = Math.floor(bIdx), b1 = Math.min(b0 + 1, sm1), bf = bIdx - b0

    const idx = (ri: number, gi: number, bi: number): number => (bi * size * size + gi * size + ri) * 3
    const i000 = idx(r0, g0, b0), i100 = idx(r1, g0, b0)
    const i010 = idx(r0, g1, b0), i110 = idx(r1, g1, b0)
    const i001 = idx(r0, g0, b1), i101 = idx(r1, g0, b1)
    const i011 = idx(r0, g1, b1), i111 = idx(r1, g1, b1)

    for (let c = 0; c < 3; c++) {
      const c00: number = lutData[i000 + c] * (1 - rf) + lutData[i100 + c] * rf
      const c10: number = lutData[i010 + c] * (1 - rf) + lutData[i110 + c] * rf
      const c01: number = lutData[i001 + c] * (1 - rf) + lutData[i101 + c] * rf
      const c11: number = lutData[i011 + c] * (1 - rf) + lutData[i111 + c] * rf
      const c0: number = c00 * (1 - gf) + c10 * gf
      const c1: number = c01 * (1 - gf) + c11 * gf
      d[i + c] = clamp((c0 * (1 - bf) + c1 * bf) * 255)
    }
  }
}

self.onmessage = function (e: MessageEvent<WorkerMessage>) {
  const { type, id, data, width, height, params } = e.data

  if (type === 'processPixels') {
    const d = new Uint8ClampedArray(data)
    const { glitch, oilPaint, lut } = params
    const scale: number = params.effectScale || 1

    // LUT 3D
    if (lut) applyLUT3D(d, lut)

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
