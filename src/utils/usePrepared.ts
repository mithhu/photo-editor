import { useCallback, useEffect, useState } from 'react'
import type { RenderOptions } from '../render/renderImage'
import { RenderError } from '../render/renderError'

/** Full-size rendering blocks the page, so let "please wait" appear first. */
export function waitForPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)))
}

/** Our own errors are written for people; the browser's are not. */
export function describePrepareError(err: unknown): string {
  const detail = err instanceof Error && err.name === 'Error' && err.message
    ? err.message.replace(/\.?$/, '.')
    : 'Your device may be low on memory. Closing other tabs can help.'
  return `Your photo could not be prepared. ${detail}`
}

export interface Prepared<T> {
  value: T | null
  error: string | null
  retry: () => void
  /** Try again at a smaller size. Null when that would not help. */
  retrySmaller: (() => void) | null
}

/** Each step down halves the width and height */
const MAX_STEPS_DOWN = 3

interface PreparedState<T> {
  value: T | null
  error: string | null
  smallerHelps: boolean
}

const PENDING = { value: null, error: null, smallerHelps: false }

/**
 * Run slow work once when a dialog opens. Both value and error are null while
 * it runs. `prepare` must be stable (useCallback).
 */
export function usePrepared<T>(prepare: (options: RenderOptions) => Promise<T>): Prepared<T> {
  const [state, setState] = useState<PreparedState<T>>(PENDING)
  const [attempt, setAttempt] = useState<{ smaller: number }>({ smaller: 0 })

  useEffect(() => {
    let current = true
    const run = async (): Promise<void> => {
      await waitForPaint()
      if (!current) return
      try {
        const value = await prepare(attempt.smaller ? { scale: 0.5 ** attempt.smaller } : {})
        if (current) setState({ value, error: null, smallerHelps: false })
      } catch (err: unknown) {
        console.error('Could not prepare the photo', err)
        if (current) setState({ value: null, error: describePrepareError(err), smallerHelps: err instanceof RenderError && err.smallerHelps })
      }
    }
    void run()
    return () => { current = false }
  }, [prepare, attempt])

  const retry = useCallback((): void => {
    setState(PENDING)
    setAttempt(({ smaller }) => ({ smaller }))
  }, [])

  const retrySmaller = useCallback((): void => {
    setState(PENDING)
    setAttempt(({ smaller }) => ({ smaller: smaller + 1 }))
  }, [])

  const { value, error, smallerHelps } = state
  return { value, error, retry, retrySmaller: smallerHelps && attempt.smaller < MAX_STEPS_DOWN ? retrySmaller : null }
}
