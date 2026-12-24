import type { Engine } from '../engine/engine'
import type { ParsedLUT } from './lutParser'

/**
 * Apply a parsed 3D LUT to RGBA pixels using trilinear interpolation.
 * For 1D LUTs, applies per-channel lookup.
 */
export function applyLUT(d: Uint8ClampedArray, lut: ParsedLUT, engine: Engine | null = null): void {
  if (!lut || !lut.data || !lut.size) return

  const { size, type, data, domainMin, domainMax } = lut

  if (type === '1d') {
    applyLUT1D(d, size, data, domainMin, domainMax)
  } else if (engine) {
    engine.applyLUT(d, lut)
  } else {
    applyLUT3D(d, size, data, domainMin, domainMax)
  }
}

function applyLUT1D(d: Uint8ClampedArray, size: number, data: Float32Array, domainMin: number[], domainMax: number[]): void {
  const rangeR = domainMax[0] - domainMin[0]
  const rangeG = domainMax[1] - domainMin[1]
  const rangeB = domainMax[2] - domainMin[2]
  const maxIdx = size - 1

  for (let i = 0; i < d.length; i += 4) {
    const nr = (d[i] / 255 - domainMin[0]) / rangeR
    const ng = (d[i + 1] / 255 - domainMin[1]) / rangeG
    const nb = (d[i + 2] / 255 - domainMin[2]) / rangeB

    const ri = Math.min(maxIdx, Math.max(0, nr * maxIdx))
    const gi = Math.min(maxIdx, Math.max(0, ng * maxIdx))
    const bi = Math.min(maxIdx, Math.max(0, nb * maxIdx))

    const rLo = Math.floor(ri), rHi = Math.min(maxIdx, rLo + 1), rFrac = ri - rLo
    const gLo = Math.floor(gi), gHi = Math.min(maxIdx, gLo + 1), gFrac = gi - gLo
    const bLo = Math.floor(bi), bHi = Math.min(maxIdx, bLo + 1), bFrac = bi - bLo

    d[i]     = Math.min(255, Math.max(0, Math.round((data[rLo * 3]     * (1 - rFrac) + data[rHi * 3]     * rFrac) * 255)))
    d[i + 1] = Math.min(255, Math.max(0, Math.round((data[gLo * 3 + 1] * (1 - gFrac) + data[gHi * 3 + 1] * gFrac) * 255)))
    d[i + 2] = Math.min(255, Math.max(0, Math.round((data[bLo * 3 + 2] * (1 - bFrac) + data[bHi * 3 + 2] * bFrac) * 255)))
  }
}

/** Where each of the 256 values of a channel falls in the cube: the steps below and above it, and how far between */
function positions(size: number, stride: number, min: number, max: number): { low: Int32Array; high: Int32Array; between: Float64Array } {
  const low = new Int32Array(256), high = new Int32Array(256), between = new Float64Array(256)
  for (let v = 0; v < 256; v++) {
    const exact = Math.min(size - 1, Math.max(0, ((v / 255 - min) / (max - min)) * (size - 1)))
    const step = Math.floor(exact)
    low[v] = step * stride
    high[v] = Math.min(size - 1, step + 1) * stride
    between[v] = exact - step
  }
  return { low, high, between }
}

/** engine/src/lut.rs does the same, faster. */
function applyLUT3D(d: Uint8ClampedArray, size: number, data: Float32Array, domainMin: number[], domainMax: number[]): void {
  // .cube ordering: R changes fastest, then G, then B
  const red = positions(size, 3, domainMin[0], domainMax[0])
  const green = positions(size, size * 3, domainMin[1], domainMax[1])
  const blue = positions(size, size * size * 3, domainMin[2], domainMax[2])

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    const r0 = red.low[r], r1 = red.high[r], rf = red.between[r]
    const g0 = green.low[g], g1 = green.high[g], gf = green.between[g]
    const b0 = blue.low[b], b1 = blue.high[b], bf = blue.between[b]

    for (let c = 0; c < 3; c++) {
      const c00 = data[b0 + g0 + r0 + c] * (1 - rf) + data[b0 + g0 + r1 + c] * rf
      const c10 = data[b0 + g1 + r0 + c] * (1 - rf) + data[b0 + g1 + r1 + c] * rf
      const c01 = data[b1 + g0 + r0 + c] * (1 - rf) + data[b1 + g0 + r1 + c] * rf
      const c11 = data[b1 + g1 + r0 + c] * (1 - rf) + data[b1 + g1 + r1 + c] * rf
      const c0 = c00 * (1 - gf) + c10 * gf
      const c1 = c01 * (1 - gf) + c11 * gf
      d[i + c] = Math.min(255, Math.max(0, Math.round((c0 * (1 - bf) + c1 * bf) * 255)))
    }
  }
}
