/** Moves pixels along a field of offsets. Shared by all effects that reshape a face. */
export interface WarpField {
  /** Area covered, in image pixels */
  x: number
  y: number
  width: number
  height: number
  /** How far each pixel's content moves: x and y for every pixel of the area */
  offsets: Float32Array
}

const clamp = (v: number, max: number): number => (v < 0 ? 0 : v > max ? max : v)

/** Write the moved pixels of `src` to `dst`, which starts as a copy of it. Returns whether anything moved. */
export function warpPixels(src: Uint8ClampedArray, dst: Uint8ClampedArray, width: number, height: number, field: WarpField): boolean {
  let moved = false
  for (let fy = 0; fy < field.height; fy++) {
    for (let fx = 0; fx < field.width; fx++) {
      const f = (fy * field.width + fx) * 2
      const dx = field.offsets[f]
      const dy = field.offsets[f + 1]
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) continue
      moved = true

      const sx = clamp(field.x + fx - dx, width - 1)
      const sy = clamp(field.y + fy - dy, height - 1)
      const x0 = Math.floor(sx)
      const y0 = Math.floor(sy)
      const right = x0 < width - 1 ? 4 : 0
      const below = y0 < height - 1 ? width * 4 : 0
      const i = (y0 * width + x0) * 4
      const tx = sx - x0
      const ty = sy - y0
      // Weighted by alpha: see-through pixels are stored as black and would darken the edge of a cut-out.
      const a00 = (1 - tx) * (1 - ty) * src[i + 3]
      const a10 = tx * (1 - ty) * src[i + right + 3]
      const a01 = (1 - tx) * ty * src[i + below + 3]
      const a11 = tx * ty * src[i + below + right + 3]
      const alpha = a00 + a10 + a01 + a11
      const o = ((field.y + fy) * width + field.x + fx) * 4
      for (let c = 0; c < 3; c++) {
        dst[o + c] = alpha > 0
          ? (src[i + c] * a00 + src[i + right + c] * a10 + src[i + below + c] * a01 + src[i + below + right + c] * a11) / alpha
          : 0
      }
      dst[o + 3] = alpha
    }
  }
  return moved
}
