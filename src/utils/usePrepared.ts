import { useCallback, useEffect, useState } from 'react'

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
}

interface PreparedState<T> {
  value: T | null
  error: string | null
  /** What it was made from */
  prepare: unknown
  version: unknown
}

const PENDING = { value: null, error: null, prepare: null, version: null }

/**
 * Run slow work when a dialog opens, and again when `prepare` or `version` changes.
 * Both value and error are null while it runs or while `prepare` is null. `prepare`
 * must be stable (useCallback).
 */
export function usePrepared<T>(prepare: (() => Promise<T>) | null, version: unknown = null): Prepared<T> {
  const [state, setState] = useState<PreparedState<T>>(PENDING)
  const [attempt, setAttempt] = useState<number>(0)

  useEffect(() => {
    if (!prepare) return
    let current = true
    const run = async (): Promise<void> => {
      await waitForPaint()
      if (!current) return
      try {
        const value = await prepare()
        if (current) setState({ value, error: null, prepare, version })
      } catch (err: unknown) {
        console.error('Could not prepare the photo', err)
        if (current) setState({ value: null, error: describePrepareError(err), prepare, version })
      }
    }
    void run()
    return () => { current = false }
  }, [prepare, version, attempt])

  const retry = useCallback((): void => {
    setState(PENDING)
    setAttempt((n) => n + 1)
  }, [])

  const isCurrent = state.prepare === prepare && state.version === version
  return { value: isCurrent ? state.value : null, error: isCurrent ? state.error : null, retry }
}
