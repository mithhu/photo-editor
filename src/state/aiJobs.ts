/**
 * Runs the AI tools that take a while, one at a time.
 *
 * This lives outside the panels because they come and go: a job goes on when its
 * panel is closed, and shows its progress when it is opened again. A result is
 * only used while the photo it was made from is still the open one.
 */
import { useSyncExternalStore } from 'react'
import type { EditState, RetouchOp } from '../types'
import { retouchSince } from './bakedRetouch'

export type AiJobKind = 'background' | 'replace-background' | 'smart-crop' | 'portrait-crop' | 'style' | 'upscale' | 'denoise'

export interface JobContext {
  /** Aborted when cancelled or when another photo is opened */
  signal: AbortSignal
  report: (message: string, percent?: number) => void
}

export interface RunningJob {
  kind: AiJobKind
  message: string
  percent: number | null
}

export interface JobOutcome {
  kind: AiJobKind
  failed: boolean
  message: string
}

/** One version of the photo that a cut-out belongs to */
export interface CutoutUse {
  photo: string
  /** Retouching of `photo` that `subject` already contains */
  baked: readonly RetouchOp[]
  /** The photo without its background */
  subject: string
}

/** A photo with its background removed, kept so that other backgrounds can be tried */
export interface Cutout {
  /** What it was cut out of */
  original: string
  uses: CutoutUse[]
}

/** The cut-out for the photo as it is now, with the retouching it still lacks. Null for other photos, or ones changed since. */
export function findSubject(cutout: Cutout | null, photo: string | null, retouch: EditState['retouch']): { subject: string; missing: RetouchOp[] } | null {
  const use = cutout?.uses.find((u) => u.photo === photo)
  const missing = use ? retouchSince(retouch ?? [], use.baked) : null
  return use && missing ? { subject: use.subject, missing } : null
}

export interface AiJobsState {
  running: RunningJob | null
  outcome: JobOutcome | null
  cutout: Cutout | null
}

/** Shown to people, so keep messages thrown by jobs readable */
function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  if (/array length|memory|OOM|allocation/i.test(message)) return 'This device ran out of memory. Your photo was not changed.'
  return message || 'Something went wrong. Your photo was not changed.'
}

export interface AiJobs {
  getState: () => AiJobsState
  subscribe: (listener: () => void) => () => void
  /** Start a job; ignored while another is running. `apply` returns a message to show, if any. */
  run: <T>(kind: AiJobKind, work: (context: JobContext) => Promise<T>, apply: (result: T) => string | void) => Promise<void>
  cancel: () => void
  /** True while a tool is making a new version of the photo */
  isReplacingPhoto: () => boolean
  setCutout: (cutout: Cutout) => void
  /** Tell the jobs which photo is open */
  setPhoto: (src: string | null) => void
}

/** These only change the crop */
const KEEPS_PHOTO: AiJobKind[] = ['smart-crop', 'portrait-crop']

export function createAiJobs(): AiJobs {
  let state: AiJobsState = { running: null, outcome: null, cutout: null }
  let current: AbortController | null = null
  let photo: string | null = null
  /** The next photo change is a job's own result, so its message still applies */
  let isOwnResult = false
  const listeners = new Set<() => void>()

  const update = (changes: Partial<AiJobsState>): void => {
    state = { ...state, ...changes }
    listeners.forEach((listener) => listener())
  }

  const stop = (): void => {
    current?.abort()
    current = null
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    run: async (kind, work, apply) => {
      if (current) return
      const controller = new AbortController()
      current = controller
      const isCurrent = (): boolean => current === controller
      isOwnResult = false
      update({ running: { kind, message: '', percent: null }, outcome: null })
      try {
        const result = await work({
          signal: controller.signal,
          report: (message, percent) => {
            if (isCurrent()) update({ running: { kind, message, percent: percent ?? null } })
          },
        })
        if (!isCurrent()) return
        isOwnResult = !KEEPS_PHOTO.includes(kind)
        const message = apply(result)
        current = null
        update({ running: null, outcome: typeof message === 'string' ? { kind, failed: false, message } : null })
      } catch (error: unknown) {
        // Cancelled, or for a photo that is no longer open
        if (!isCurrent()) return
        current = null
        console.warn(`[AI] ${kind} failed:`, error)
        update({ running: null, outcome: { kind, failed: true, message: describeError(error) } })
      }
    },
    cancel: () => {
      stop()
      update({ running: null, outcome: null })
    },
    isReplacingPhoto: () => state.running !== null && !KEEPS_PHOTO.includes(state.running.kind),
    setCutout: (cutout) => update({ cutout }),
    setPhoto: (src) => {
      if (src === photo) return
      photo = src
      if (!src) update({ cutout: null })
      const keepOutcome = isOwnResult
      isOwnResult = false
      if (keepOutcome) return
      stop()
      if (state.running || state.outcome) update({ running: null, outcome: null })
    },
  }
}

export const aiJobs = createAiJobs()

export function useAiJobs(): AiJobsState {
  return useSyncExternalStore(aiJobs.subscribe, aiJobs.getState)
}
