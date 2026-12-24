/**
 * How grainy a photo is, measured where it is smoothest: nearly every photo has a
 * patch of sky, wall or blur.
 *
 * It looks at a half-size copy, because phones and JPEG smooth the finest grain into
 * soft specks. Close-ups of grass or gravel are rough all over, but grain also differs
 * from colour to colour, and their texture hardly does.
 */

const TILE = 16
const ENOUGH_TILES = 8
/** The share of tiles that is smoother than the one we go by */
const SMOOTH_SHARE = 0.1

export interface TileNoise {
  brightness: number
  /** Noise in the differences between the channels */
  colour: number
}

/** How much pixels differ from what their neighbours predict (Immerkær 1996), without the tile's outer pixels */
function roughness(plane: Float32Array, width: number, x0: number, y0: number): number {
  let sum = 0
  for (let y = y0 + 1; y < y0 + TILE - 1; y++) {
    for (let x = x0 + 1; x < x0 + TILE - 1; x++) {
      const i = y * width + x
      sum += Math.abs(
        plane[i - width - 1] - 2 * plane[i - width] + plane[i - width + 1]
        - 2 * plane[i - 1] + 4 * plane[i] - 2 * plane[i + 1]
        + plane[i + width - 1] - 2 * plane[i + width] + plane[i + width + 1],
      )
    }
  }
  return (Math.sqrt(Math.PI / 2) / 6) * (sum / (TILE - 2) ** 2)
}

/** Noise in each usable tile of some RGBA pixels, in steps of 255 */
export function noiseOfTiles(pixels: Uint8ClampedArray, width: number, height: number): TileNoise[] {
  const w = width >> 1, h = height >> 1
  const luma = new Float32Array(w * h), redGreen = new Float32Array(w * h), blueGreen = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * 2 * width + x * 2) * 4
      const corners = [i, i + 4, i + width * 4, i + width * 4 + 4]
      const mean = (c: number): number => corners.reduce((sum, k) => sum + pixels[k + c], 0) / 4
      const r = mean(0), g = mean(1), b = mean(2), o = y * w + x
      // Unknown where see-through; that makes the whole tile unusable
      luma[o] = mean(3) < 255 ? NaN : 0.2126 * r + 0.7152 * g + 0.0722 * b
      redGreen[o] = r - g
      blueGreen[o] = b - g
    }
  }
  const found: TileNoise[] = []
  for (let y = 0; y + TILE <= h; y += TILE) {
    for (let x = 0; x + TILE <= w; x += TILE) {
      let mean = 0
      for (let dy = 0; dy < TILE; dy++) for (let dx = 0; dx < TILE; dx++) mean += luma[(y + dy) * w + x + dx]
      mean /= TILE ** 2
      // Black and burnt-out areas show no grain, whatever the camera did
      if (!(mean > 8 && mean < 246)) continue
      found.push({
        brightness: roughness(luma, w, x, y),
        colour: (roughness(redGreen, w, x, y) + roughness(blueGreen, w, x, y)) / 2,
      })
    }
  }
  return found
}

const smoothest = (values: number[]): number => values.sort((a, b) => a - b)[Math.floor(values.length * SMOOTH_SHARE)]

/** About 0.5 for a clean photo, 2 for visible grain and 4 for a lot */
export function noiseLevel(tiles: TileNoise[]): number {
  if (tiles.length < ENOUGH_TILES) return 0
  return Math.min(smoothest(tiles.map((t) => t.brightness)), 1 + 4 * smoothest(tiles.map((t) => t.colour)))
}
