import { boxBlur } from './blur'

/** Long side of the map in pixels. The same for a preview and an export, so clarity looks the same in both. */
const MAP_SIZE = 200
const RADIUS = 4

/**
 * A small, blurred map of how bright each part of the picture is, for clarity.
 * Every channel holds the brightness.
 */
export function measureLocalBrightness(source: HTMLCanvasElement): ImageData {
  const scale = Math.min(1, MAP_SIZE / Math.max(source.width, source.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const map = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = map.data
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
  boxBlur(d, map.width, map.height, RADIUS)
  boxBlur(d, map.width, map.height, RADIUS)
  return map
}
