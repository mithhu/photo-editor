/** Colour grading for photos that may be larger than the graphics card can take in one piece. */
import { measureLocalBrightness } from '../utils/localBrightness'
import { reachOf, renderWithWebGL, type WebGLRenderParams } from '../utils/webglRenderer'
import { releaseCanvas } from './retouch'
import { planTiles } from './tilePlan'

const TILE_SIZES = [4096, 2048, 1024]

/** Tile sizes to try for a canvas, largest first. Infinity means in one piece. */
export function tileSizesFor({ width, height }: HTMLCanvasElement): number[] {
  return [Infinity, ...TILE_SIZES.filter((size) => size < Math.max(width, height))]
}

function openCopy(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  // Replace what is there, also where the photo is see-through
  ctx.globalCompositeOperation = 'copy'
  return ctx
}

/**
 * Grade the canvas in place. Every tile size gives the same picture.
 * Returns false when the graphics card could not do it; the canvas may then be half done.
 */
export function gradeInTiles(canvas: HTMLCanvasElement, params: WebGLRenderParams, tileSize: number): boolean {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')!
  const localBrightness = params.clarity ? measureLocalBrightness(canvas) : null
  const overlap = reachOf(params)
  const columns = planTiles(width, tileSize, overlap)
  const rows = planTiles(height, tileSize, overlap)
  if (!columns || !rows) return false

  if (columns.length === 1 && rows.length === 1) {
    const graded = renderWithWebGL(canvas, params, localBrightness)
    if (!graded) return false
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(graded, 0, 0)
    return true
  }

  const tileW = Math.min(width, tileSize), tileH = Math.min(height, tileSize)
  // Tiles overlap ones already graded, so the ungraded rows are kept aside
  const band = openCopy(width, tileH)
  const tile = openCopy(tileW, tileH)
  try {
    let bandFrom = 0
    band.drawImage(canvas, 0, 0)
    for (const row of rows) {
      const moved = row.from - bandFrom
      if (moved > 0) {
        band.globalCompositeOperation = 'copy'
        band.drawImage(band.canvas, 0, -moved)
        band.globalCompositeOperation = 'source-over'
        band.clearRect(0, tileH - moved, width, moved)
        band.drawImage(canvas, 0, bandFrom + tileH, width, moved, 0, tileH - moved, width, moved)
        bandFrom = row.from
      }
      for (const column of columns) {
        tile.drawImage(band.canvas, -column.from, 0)
        const graded = renderWithWebGL(tile.canvas, params, localBrightness, { x: column.from, y: row.from, whole: { w: width, h: height } })
        if (!graded) return false
        const w = column.keepTo - column.keepFrom, h = row.keepTo - row.keepFrom
        ctx.clearRect(column.keepFrom, row.keepFrom, w, h)
        ctx.drawImage(graded, column.keepFrom - column.from, row.keepFrom - row.from, w, h, column.keepFrom, row.keepFrom, w, h)
      }
    }
    return true
  } finally {
    releaseCanvas(band.canvas)
    releaseCanvas(tile.canvas)
  }
}
