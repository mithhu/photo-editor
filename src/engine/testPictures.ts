/** Pictures for the engine's tests, its speed check and the speed page. No photo of anyone has to be shipped. */

/** Same numbers every time, from 0 to 1 */
export function createNumbers(seed = 1): () => number {
  let a = seed
  return () => {
    a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff
    return a / 0x7fffffff
  }
}

/** A dim evening scene with the grain of a phone camera: a sky, hills, lit windows. RGBA. */
export function eveningScene(width: number, height: number, grain = 26, seed = 1): Uint8ClampedArray<ArrayBuffer> {
  const next = createNumbers(seed)
  const data = new Uint8ClampedArray(width * height * 4)
  const hills = Array.from({ length: width }, (_, x) => (0.55 + 0.08 * Math.sin((x / width) * 7) + 0.03 * Math.sin((x / width) * 23)) * height)
  const windowW = width / 24, windowH = height / 14
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sky = y / height
      let r = 34 + 90 * sky, g = 40 + 46 * sky, b = 78 - 10 * sky
      if (y > hills[x]) {
        const shade = 0.75 + 0.25 * Math.sin(x / 19) * Math.cos(y / 23)
        r = 26 * shade
        g = 34 * shade
        b = 30 * shade
        const col = Math.floor(x / windowW), row = Math.floor(y / windowH)
        const inWindow = x % windowW > windowW * 0.35 && y % windowH > windowH * 0.45
        if (inWindow && y > hills[x] + windowH && (col * 7 + row * 3) % 5 === 0) {
          r = 214
          g = 164
          b = 84
        }
      }
      const i = (y * width + x) * 4
      data[i] = r + (next() - 0.5) * grain
      data[i + 1] = g + (next() - 0.5) * grain
      data[i + 2] = b + (next() - 0.5) * grain
      data[i + 3] = 255
    }
  }
  return data
}

/** 1 inside a circle */
export function circleMask(width: number, height: number, radius: number): Uint8Array<ArrayBuffer> {
  const mask = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) mask[y * width + x] = (x - width / 2) ** 2 + (y - height / 2) ** 2 < radius ** 2 ? 1 : 0
  }
  return mask
}

/** A warm, faded look, as a 3D table */
export function warmLook(size = 33): { size: number; type: '3d'; data: Float32Array; domainMin: number[]; domainMax: number[] } {
  const data = new Float32Array(size ** 3 * 3)
  let i = 0
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const [x, y, z] = [r, g, b].map((v) => v / (size - 1))
    data[i++] = Math.min(1, 0.06 + x ** 0.85)
    data[i++] = 0.04 + 0.92 * y
    data[i++] = 0.1 + 0.75 * z ** 1.1
  }
  return { size, type: '3d', data, domainMin: [0, 0, 0], domainMax: [1, 1, 1] }
}

/** Largest difference between two pictures, in steps of 255 */
export function largestDifference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let largest = a.length === b.length ? 0 : Infinity
  for (let i = 0; i < a.length; i++) largest = Math.max(largest, Math.abs(a[i] - b[i]))
  return largest
}
