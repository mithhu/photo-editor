import { packPatch, type PackedPatch } from '../render/removalPatch'
import { dilate, inpaint, InpaintError, type InpaintProblem } from '../utils/inpaint'

export interface InpaintRequest {
  data: ArrayBuffer
  mask: ArrayBuffer
  width: number
  height: number
  /** Pixels to add around the mask, so no outline of the object is left */
  grow: number
}

export type InpaintReply =
  | { type: 'progress'; fraction: number }
  | { type: 'done'; patch: PackedPatch }
  | { type: 'problem'; problem: InpaintProblem }

const reply = (message: InpaintReply, transfer: Transferable[] = []): void => self.postMessage(message, { transfer })

self.onmessage = (event: MessageEvent<InpaintRequest>) => {
  const { data, mask, width, height, grow } = event.data
  try {
    const result = inpaint({
      data: new Uint8ClampedArray(data),
      mask: dilate(new Uint8Array(mask), width, height, grow),
      width,
      height,
      onProgress: (fraction) => reply({ type: 'progress', fraction }),
    })
    const patch = packPatch(result.data, result.changed, width, height)
    if (!patch) throw new InpaintError('empty')
    reply({ type: 'done', patch }, [patch.runs, patch.pixels])
  } catch (error) {
    if (!(error instanceof InpaintError)) throw error
    reply({ type: 'problem', problem: error.problem })
  }
}
