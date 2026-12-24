import type { JobContext } from '../state/aiJobs'
import { denoiseInBands } from './denoiseInBands'
import { canvasToDataUrl, drawPhoto, loadPhoto } from './photoCanvas'

/** Reduce noise without changing the photo's size or transparency. `strength` goes from 0 to 1. */
export async function denoisePhoto(src: string, strength: number, { signal, report }: JobContext): Promise<string> {
  report('Preparing...')
  const canvas = drawPhoto(await loadPhoto(src))
  signal.throwIfAborted()
  const ctx = canvas.getContext('2d')!
  const result = await denoiseInBands(ctx.getImageData(0, 0, canvas.width, canvas.height), strength, {
    signal,
    onProgress: (fraction) => report('Reducing noise...', Math.floor(fraction * 100)),
  })
  ctx.putImageData(result, 0, 0)
  report('Finishing...')
  return canvasToDataUrl(canvas)
}
