/// <reference lib="webworker" />
/** Times the TypeScript and the Rust version of the same work, for the speed page. */
import { loadEngine, type Engine } from '../engine/engine'
import { circleMask, eveningScene, largestDifference, warmLook } from '../engine/testPictures'
import { denoiseRows } from '../utils/denoiseRows'
import { inpaint } from '../utils/inpaint'
import { applyLUT } from '../utils/lutApply'

declare const self: DedicatedWorkerGlobalScope

export const TASKS = ['noise', 'removal', 'look'] as const
export type SpeedTask = (typeof TASKS)[number]

export interface SpeedRequest {
  /** Null for the built-in scene */
  photo: { pixels: ArrayBuffer; width: number; height: number } | null
}

export interface TaskTimes {
  typescript: number
  rust: number
  /** Largest difference between the two results, in steps of 255 */
  difference: number
}

export type SpeedMessage =
  | { type: 'started'; task: SpeedTask }
  | { type: 'finished'; task: SpeedTask; times: TaskTimes }
  /** Gives the photo back, for the test with several workers */
  | { type: 'done'; pixels: ArrayBuffer; width: number; height: number }
  | { type: 'no-engine' }

const SCENE = { width: 4000, height: 3000 }
const STRENGTH = 0.5
const HOLE_PICTURE = 900
const MAX_RUNS = 3
const ENOUGH_MS = 4000

/** The middle of up to three runs, fewer if they take long */
function time(run: () => Uint8ClampedArray): { ms: number; result: Uint8ClampedArray } {
  const all: number[] = []
  let result: Uint8ClampedArray
  let spent = 0
  do {
    const start = performance.now()
    result = run()
    all.push(performance.now() - start)
    spent += all[all.length - 1]
  } while (all.length < MAX_RUNS && spent < ENOUGH_MS)
  all.sort((a, b) => a - b)
  return { ms: all[Math.floor((all.length - 1) / 2)], result }
}

function middleOf(pixels: Uint8ClampedArray, width: number, height: number): { data: Uint8ClampedArray; size: number } {
  const size = Math.min(HOLE_PICTURE, width, height)
  const left = (width - size) >> 1, top = (height - size) >> 1
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) data.set(pixels.subarray(((top + y) * width + left) * 4, ((top + y) * width + left + size) * 4), y * size * 4)
  return { data, size }
}

function run(task: SpeedTask, pixels: Uint8ClampedArray, width: number, height: number): (engine: Engine | null) => Uint8ClampedArray {
  if (task === 'noise') return (engine) => denoiseRows(pixels, width, 0, height, STRENGTH, engine)
  if (task === 'look') {
    const look = warmLook()
    const copy = new Uint8ClampedArray(pixels.length)
    return (engine) => {
      copy.set(pixels)
      applyLUT(copy, look, engine)
      return copy
    }
  }
  const { data, size } = middleOf(pixels, width, height)
  const mask = circleMask(size, size, size / 6)
  return (engine) => inpaint({ data, mask, width: size, height: size, engine }).data
}

async function test({ photo }: SpeedRequest): Promise<void> {
  const post = (message: SpeedMessage, transfer: Transferable[] = []): void => self.postMessage(message, transfer)
  const engine = await loadEngine()
  if (!engine) {
    post({ type: 'no-engine' })
    return
  }
  const { width, height } = photo ?? SCENE
  const pixels = photo ? new Uint8ClampedArray(photo.pixels) : eveningScene(width, height)
  for (const task of TASKS) {
    post({ type: 'started', task })
    const work = run(task, pixels, width, height)
    const slow = time(() => work(null))
    // The look is applied to one shared copy
    const expected = task === 'look' ? slow.result.slice() : slow.result
    const fast = time(() => work(engine))
    post({ type: 'finished', task, times: { typescript: slow.ms, rust: fast.ms, difference: largestDifference(expected, fast.result) } })
  }
  post({ type: 'done', pixels: pixels.buffer as ArrayBuffer, width, height }, [pixels.buffer])
}

self.onmessage = ({ data }: MessageEvent<SpeedRequest>) => {
  // An error inside a promise would not reach the page
  test(data).catch((error: unknown) => setTimeout(() => { throw error }))
}
