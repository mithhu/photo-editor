/** Filters that are a colour table instead of a list of steps */
import { VIVID, VIVID_COOL, VIVID_WARM } from '../data/vividLooks'
import type { ParsedLUT } from '../utils/lutParser'

const PACKED = { vivid: VIVID, 'vivid-warm': VIVID_WARM, 'vivid-cool': VIVID_COOL }
export type LookId = keyof typeof PACKED

/** Steps per channel */
export const LOOK_SIZE = 33

/** RGB values from 0 to 255. Red changes fastest, then green, then blue, as in .cube files. */
export function unpackLook(packed: string): Uint8Array {
  const values = new Int32Array(LOOK_SIZE ** 3 * 3)
  let at = 0
  const next = (): number => packed.charCodeAt(at++) - 35
  for (let i = 0; i < values.length; i++) {
    const value = next()
    // '~' marks a difference too large for one character
    values[i] = value === 91 ? next() * 64 + next() - 256 : value - 45
  }
  // Undo the differences along red, green and blue
  for (const stride of [3, 3 * LOOK_SIZE, 3 * LOOK_SIZE ** 2]) {
    for (let i = stride; i < values.length; i++) {
      if (Math.floor(i / stride) % LOOK_SIZE !== 0) values[i] += values[i - stride]
    }
  }
  return Uint8Array.from(values)
}

const unpacked = new Map<LookId, Uint8Array>()

export function getLook(id: LookId): Uint8Array {
  let look = unpacked.get(id)
  if (!look) unpacked.set(id, look = unpackLook(PACKED[id]))
  return look
}

/** The same table in the form applyLUT takes, for the thumbnails */
export function lookAsLUT(id: LookId): ParsedLUT {
  return { type: '3d', size: LOOK_SIZE, data: Float32Array.from(getLook(id), (v) => v / 255), domainMin: [0, 0, 0], domainMax: [1, 1, 1] }
}
