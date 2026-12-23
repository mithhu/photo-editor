import type Upscaler from 'upscaler'
import { getRenderLimits } from '../render/limits'
import type { JobContext } from '../state/aiJobs'
import { boxBlur } from './blur'
import { downloadError } from './downloadError'
import { canvasToDataUrl, drawPhoto, loadPhoto } from './photoCanvas'
import { cutIntoTiles, describeTimeLeft, describeUpscaleLimit, UPSCALE_FACTOR, type Tile } from './upscalePlan'

const TILE_SIZE = 128
const TILE_OVERLAP = 8
/** Pieces to time before judging how long the whole photo takes; the first also starts the model */
const WARMUP_TILES = 2
const TIMED_TILES = 4
const MAX_MINUTES = 15
/** Below this alpha, stored colors are too coarse to use */
const FAINT = 32

let loading: Promise<InstanceType<typeof Upscaler>> | null = null

function getUpscaler(): Promise<InstanceType<typeof Upscaler>> {
  if (!loading) {
    loading = (async () => {
      const { default: UpscalerClass } = await import('upscaler')
      const upscaler = new UpscalerClass()
      await upscaler.getModel()
      return upscaler
    })()
    loading.catch((err) => {
      console.warn('[Upscale] Could not load the model:', err)
      loading = null
    })
  }
  return loading
}

/** The model knows no transparency. Continue the subject's colors outwards, or its edge would get a dark line. */
function fillSeeThrough({ data, width, height }: ImageData): boolean {
  let found = false
  for (let i = 3; i < data.length && !found; i += 4) found = data[i] < 255
  if (!found) return false
  const nearby = new Uint8ClampedArray(data)
  boxBlur(nearby, width, height, 4)
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < FAINT && nearby[i + 3] > 0) for (let c = i; c < i + 3; c++) data[c] = nearby[c]
    data[i + 3] = 255
  }
  return true
}

async function upscaleTile(upscaler: InstanceType<typeof Upscaler>, photo: HTMLCanvasElement, tile: Tile): Promise<ImageData> {
  const input = photo.getContext('2d')!.getImageData(tile.x, tile.y, tile.w, tile.h)
  const hasAlpha = fillSeeThrough(input)
  const canvas = document.createElement('canvas')
  canvas.width = tile.w
  canvas.height = tile.h
  canvas.getContext('2d')!.putImageData(input, 0, 0)

  const tensor = await upscaler.upscale(canvas, { output: 'tensor' })
  const [height, width] = tensor.shape
  let rgb: Awaited<ReturnType<typeof tensor.data>>
  try {
    rgb = await tensor.data()
  } finally {
    tensor.dispose()
  }

  const output = new ImageData(width, height)
  for (let p = 0, i = 0; i < output.data.length; p += 3, i += 4) {
    output.data[i] = rgb[p]
    output.data[i + 1] = rgb[p + 1]
    output.data[i + 2] = rgb[p + 2]
    output.data[i + 3] = 255
  }
  if (hasAlpha) {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(photo, tile.x, tile.y, tile.w, tile.h, 0, 0, width, height)
    const alpha = ctx.getImageData(0, 0, width, height).data
    for (let i = 3; i < alpha.length; i += 4) output.data[i] = alpha[i]
  }
  return output
}

export interface UpscaledPhoto {
  src: string
  width: number
  height: number
}

/** Double the photo's size. Rejects, leaving the photo alone, when this device cannot do it. */
export async function upscaleImage(src: string, { signal, report }: JobContext): Promise<UpscaledPhoto> {
  report('Preparing...')
  const img = await loadPhoto(src)
  const size = { w: img.naturalWidth, h: img.naturalHeight }
  const limit = describeUpscaleLimit(size, getRenderLimits())
  if (limit) throw new Error(limit)

  report('Loading the upscale model...')
  const upscaler = await getUpscaler().catch((err: unknown) => {
    throw downloadError('The upscaler', err)
  })
  signal.throwIfAborted()

  const photo = drawPhoto(img)
  const result = document.createElement('canvas')
  result.width = size.w * UPSCALE_FACTOR
  result.height = size.h * UPSCALE_FACTOR
  const ctx = result.getContext('2d')!
  const tiles = cutIntoTiles(size, TILE_SIZE, TILE_OVERLAP)

  let timedFrom = performance.now()
  for (const [i, tile] of tiles.entries()) {
    const pixels = await upscaleTile(upscaler, photo, tile)
    const k = UPSCALE_FACTOR
    ctx.putImageData(
      pixels, tile.x * k, tile.y * k,
      (tile.keepX - tile.x) * k, (tile.keepY - tile.y) * k, tile.keepW * k, tile.keepH * k,
    )
    // Let the page respond, and notice a cancel
    await new Promise((resolve) => setTimeout(resolve, 0))
    signal.throwIfAborted()

    const finished = i + 1
    const timed = finished - WARMUP_TILES
    if (timed === 0) timedFrom = performance.now()
    const left = timed > 0 ? ((performance.now() - timedFrom) / timed) * (tiles.length - finished) : null
    if (left !== null && timed === TIMED_TILES && left > MAX_MINUTES * 60_000) {
      throw new Error(`This would take about ${Math.round(left / 60_000)} minutes on this device, so it was stopped. Your photo was not changed.`)
    }
    const showTime = left !== null && (timed >= TIMED_TILES || finished === tiles.length)
    report(showTime ? `Upscaling, ${describeTimeLeft(left)}` : 'Upscaling...', Math.round((finished / tiles.length) * 100))
  }

  report('Finishing...')
  return { src: await canvasToDataUrl(result), width: result.width, height: result.height }
}
