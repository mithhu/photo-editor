/** Splits a photo into overlapping tiles, along one direction at a time. */

export interface TileSpan {
  /** Where the tile starts; every tile has the same length */
  from: number
  /** The part of the photo this tile is used for. The rest of it is overlap. */
  keepFrom: number
  keepTo: number
}

/** Fewer new pixels per tile than this would take forever */
const MIN_KEPT = 64

/**
 * Tiles of `tile` pixels that cover `length`, each reaching at least `overlap`
 * pixels past the part it is used for unless the photo ends there.
 * Null when the tiles are too small for that much overlap.
 */
export function planTiles(length: number, tile: number, overlap: number): TileSpan[] | null {
  if (length <= tile) return [{ from: 0, keepFrom: 0, keepTo: length }]
  if (tile - 2 * overlap < MIN_KEPT) return null
  const spans: TileSpan[] = []
  let done = 0
  while (done < length) {
    const from = Math.min(Math.max(0, done - overlap), length - tile)
    const keepTo = from + tile === length ? length : from + tile - overlap
    spans.push({ from, keepFrom: done, keepTo })
    done = keepTo
  }
  return spans
}
