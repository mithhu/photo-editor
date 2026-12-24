import { useCallback, useEffect, useRef, useState } from 'react'
import { announce } from '../utils/announce'
import { denoiseInBands, workerCount } from '../utils/denoiseInBands'
import { openPhoto } from '../utils/openPhoto'
import { drawPhoto, loadPhoto } from '../utils/photoCanvas'
import type { SpeedMessage, SpeedRequest, SpeedTask, TaskTimes } from '../workers/speedWorker'

export interface SpeedTest {
  running: boolean
  /** What is being timed now */
  current: SpeedTask | null
  times: Partial<Record<SpeedTask, TaskTimes>>
  /** Noise reduction with all workers, as the app does it */
  together: { ms: number; workers: number } | null
  size: { width: number; height: number } | null
  problem: string | null
}

const START: SpeedTest = { running: false, current: null, times: {}, together: null, size: null, problem: null }

async function readPhoto(file: File): Promise<NonNullable<SpeedRequest['photo']>> {
  const { blob } = await openPhoto(file)
  const url = URL.createObjectURL(blob)
  try {
    const canvas = drawPhoto(await loadPhoto(url))
    const { width, height } = canvas
    return { pixels: canvas.getContext('2d')!.getImageData(0, 0, width, height).data.buffer, width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function useSpeedTest(): SpeedTest & { start: (file?: File) => void } {
  const [test, setTest] = useState<SpeedTest>(START)
  const stopRef = useRef<() => void>(() => undefined)
  useEffect(() => () => stopRef.current(), [])

  const start = useCallback((file?: File): void => {
    stopRef.current()
    const stop = new AbortController()
    const worker = new Worker(new URL('../workers/speedWorker.ts', import.meta.url), { type: 'module' })
    stopRef.current = () => {
      stop.abort()
      worker.terminate()
    }
    const update = (change: (test: SpeedTest) => Partial<SpeedTest>): void => {
      if (!stop.signal.aborted) setTest((t) => ({ ...t, ...change(t) }))
    }
    const fail = (problem: string): void => {
      update(() => ({ running: false, current: null, problem }))
      stopRef.current()
    }
    const finish = async ({ pixels, width, height }: Extract<SpeedMessage, { type: 'done' }>): Promise<void> => {
      const image = new ImageData(new Uint8ClampedArray(pixels), width, height)
      const began = performance.now()
      await denoiseInBands(image, 0.5, { signal: stop.signal })
      const ms = performance.now() - began
      update(() => ({ running: false, current: null, together: { ms, workers: workerCount() }, size: { width, height } }))
      announce('The speed test is finished')
      worker.terminate()
    }

    setTest({ ...START, running: true })
    announce('The speed test has started')
    worker.onerror = () => fail('The test stopped. This device may not have enough memory for it.')
    worker.onmessage = ({ data }: MessageEvent<SpeedMessage>) => {
      if (data.type === 'started') update(() => ({ current: data.task }))
      if (data.type === 'finished') update((t) => ({ times: { ...t.times, [data.task]: data.times } }))
      if (data.type === 'no-engine') fail('This browser can’t run the Rust version, so there is nothing to compare. The app uses the TypeScript version here.')
      if (data.type === 'done') finish(data).catch(() => fail('The last part of the test failed.'))
    }
    const send = async (): Promise<void> => {
      const request: SpeedRequest = { photo: file ? await readPhoto(file) : null }
      worker.postMessage(request, request.photo ? [request.photo.pixels] : [])
    }
    send().catch((error: unknown) => fail(error instanceof Error ? error.message : 'This photo could not be opened.'))
  }, [])

  return { ...test, start }
}
