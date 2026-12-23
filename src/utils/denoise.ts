import type { JobContext } from '../state/aiJobs'
import type { DenoiseMessage, DenoiseRequest } from '../workers/denoiseWorker'
import { canvasToDataUrl, drawPhoto, loadPhoto } from './photoCanvas'

function runWorker(image: ImageData, strength: number, { signal, report }: JobContext): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/denoiseWorker.ts', import.meta.url), { type: 'module' })
    const finish = (settle: () => void): void => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
      settle()
    }
    const cancel = (): void => finish(() => reject(signal.reason))
    signal.addEventListener('abort', cancel)
    worker.onerror = () => finish(() => reject(new Error('Noise reduction failed. Your photo was not changed.')))
    worker.onmessage = ({ data }: MessageEvent<DenoiseMessage>) => {
      if ('percent' in data) report('Reducing noise...', data.percent)
      else finish(() => resolve(new ImageData(new Uint8ClampedArray(data.pixels), image.width, image.height)))
    }
    const request: DenoiseRequest = { pixels: image.data.buffer, width: image.width, height: image.height, strength }
    worker.postMessage(request, [request.pixels])
  })
}

/** Reduce noise without changing the photo's size or transparency. `strength` goes from 0 to 1. */
export async function denoisePhoto(src: string, strength: number, context: JobContext): Promise<string> {
  context.report('Preparing...')
  const canvas = drawPhoto(await loadPhoto(src))
  context.signal.throwIfAborted()
  const ctx = canvas.getContext('2d')!
  const result = await runWorker(ctx.getImageData(0, 0, canvas.width, canvas.height), strength, context)
  ctx.putImageData(result, 0, 0)
  context.report('Finishing...')
  return canvasToDataUrl(canvas)
}
