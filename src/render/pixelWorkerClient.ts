/** Promise wrapper around the pixel worker (oil paint, glitch, 3D LUT). */
export interface PixelWorkerParams {
  glitch: number
  oilPaint: number
  lut: unknown
  /** Output pixels per preview pixel, so effects keep their on-screen size */
  effectScale: number
}

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, { resolve: (d: ImageData) => void; reject: (e: Error) => void }>()

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('../workers/pixelWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (evt: MessageEvent) => {
    const { id, data, width, height } = evt.data
    const job = pending.get(id)
    pending.delete(id)
    job?.resolve(new ImageData(new Uint8ClampedArray(data), width, height))
  }
  worker.onerror = () => {
    pending.forEach((job) => job.reject(new Error('Pixel processing failed')))
    pending.clear()
    worker?.terminate()
    worker = null
  }
  return worker
}

export function processPixels(image: ImageData, params: PixelWorkerParams): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const id = ++nextId
    const w = getWorker()
    pending.set(id, { resolve, reject })
    const buffer = image.data.buffer
    w.postMessage({ type: 'processPixels', id, data: buffer, width: image.width, height: image.height, params }, [buffer])
  })
}
