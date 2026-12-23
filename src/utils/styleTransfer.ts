import type * as TF from '@tensorflow/tfjs'
import { canvasToDataUrl, drawPhoto, loadPhoto } from './photoCanvas'

const STYLE_SIZE = 256
const CONTENT_SIZE = 384
/** An uploaded style can be a full camera photo, too much for the graphics memory */
const MAX_STYLE_INPUT = 1024

let styleNet: TF.GraphModel | null = null
let transformNet: TF.GraphModel | null = null
let _tf: typeof TF | null = null

const isDev: boolean = typeof window !== 'undefined' && window.location.hostname === 'localhost'
const STYLE_MODEL_BASE: string = isDev
  ? '/proxy-style-models/arbitrary-image-stylization-tfjs'
  : 'https://reiinakano.github.io/arbitrary-image-stylization-tfjs'

const STYLE_NET_URL: string = `${STYLE_MODEL_BASE}/saved_model_style_js/model.json`
const TRANSFORM_NET_URL: string = `${STYLE_MODEL_BASE}/saved_model_transformer_separable_js/model.json`

const STYLE_NET_IDB: string = 'indexeddb://style-transfer-style-net'
const TRANSFORM_NET_IDB: string = 'indexeddb://style-transfer-transform-net'

async function getTf(): Promise<typeof TF> {
  if (!_tf) _tf = await import('@tensorflow/tfjs')
  return _tf
}

async function loadFromCacheOrNetwork(
  tf: typeof TF,
  remoteUrl: string,
  idbKey: string,
  onProgress: ((msg: string) => void) | undefined,
  label: string
): Promise<TF.GraphModel> {
  try {
    const cached = await tf.loadGraphModel(idbKey)
    onProgress?.(`${label} loaded from cache`)
    return cached
  } catch {
    // Not in cache — download from network
  }

  onProgress?.(`Downloading ${label}...`)
  const model = await tf.loadGraphModel(remoteUrl)

  try {
    await model.save(idbKey)
  } catch {
    // Save failed (e.g. storage full) — not critical
  }

  return model
}

async function loadModels(onProgress?: (msg: string) => void): Promise<void> {
  const tf = await getTf()

  if (!styleNet) {
    onProgress?.('Initializing TF.js...')
    await tf.ready()
    try {
      styleNet = await loadFromCacheOrNetwork(
        tf, STYLE_NET_URL, STYLE_NET_IDB, onProgress, 'Style model (~10 MB)'
      )
    } catch (e: unknown) {
      throw new Error('The style models could not be downloaded. Check your connection and try again.', { cause: e })
    }
  }

  if (!transformNet) {
    try {
      transformNet = await loadFromCacheOrNetwork(
        tf, TRANSFORM_NET_URL, TRANSFORM_NET_IDB, onProgress, 'Transform model (~2.5 MB)'
      )
    } catch (e: unknown) {
      throw new Error('The style models could not be downloaded. Check your connection and try again.', { cause: e })
    }
  }
}

/** Restyle a photo. The result has the photo's size, but painted detail comes from a 384px model. */
export async function applyStyleTransfer(
  photoSrc: string,
  styleImageSrc: string,
  strength: number = 1.0,
  onProgress?: (msg: string) => void
): Promise<string> {
  onProgress?.('Loading models...')
  await loadModels(onProgress)
  const tf = await getTf()

  onProgress?.('Processing style...')

  const [photo, styleImg] = await Promise.all([
    loadPhoto(photoSrc),
    loadPhoto(styleImageSrc, 'The style picture could not be opened'),
  ])

  // Checks the size before the slow part
  const result = drawPhoto(photo)

  onProgress?.('Applying style...')

  // Shrink before making a tensor: a whole photo as floats can exhaust GPU memory.
  const small = document.createElement('canvas')
  small.width = CONTENT_SIZE
  small.height = CONTENT_SIZE
  const smallCtx = small.getContext('2d')!
  smallCtx.imageSmoothingQuality = 'high'
  smallCtx.drawImage(photo, 0, 0, CONTENT_SIZE, CONTENT_SIZE)

  const style = shrink(styleImg, MAX_STYLE_INPUT)
  const stylized = tf.tidy(() => {
    const styleTensor = tf.browser.fromPixels(style).toFloat().div(255).expandDims<TF.Tensor4D>()
    const bottleneck = styleNet!.predict(tf.image.resizeBilinear(styleTensor, [STYLE_SIZE, STYLE_SIZE])) as TF.Tensor
    const content = tf.browser.fromPixels(small).toFloat().div(255).expandDims()
    const output = transformNet!.predict([content, bottleneck]) as TF.Tensor
    return output.squeeze<TF.Tensor3D>().clipByValue(0, 1) as TF.Tensor3D
  })

  onProgress?.('Rendering...')

  try {
    await tf.browser.toPixels(stylized, small)
  } finally {
    stylized.dispose()
  }

  const ctx = result.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  // Paint over the photo only, so a removed background stays transparent.
  ctx.globalCompositeOperation = 'source-atop'
  ctx.globalAlpha = Math.min(1, strength)
  ctx.drawImage(small, 0, 0, result.width, result.height)

  return canvasToDataUrl(result)
}

function shrink(img: HTMLImageElement, max: number): HTMLImageElement | HTMLCanvasElement {
  const fit = max / Math.max(img.naturalWidth, img.naturalHeight)
  if (fit >= 1) return img
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * fit))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * fit))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

export interface StylePreset {
  id: string
  name: string
}

export const STYLE_PRESETS: StylePreset[] = [
  { id: 'starry-night', name: 'Starry Night' },
  { id: 'great-wave', name: 'Great Wave' },
  { id: 'scream', name: 'The Scream' },
  { id: 'mosaic', name: 'Mosaic' },
]
