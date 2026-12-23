import { createElement, lazy, type ComponentType, type FunctionComponent } from 'react'

export interface LazyPart<P extends object> extends FunctionComponent<P> {
  /** Download it now, so opening it later is quick and works offline */
  preload: () => void
}

const failed = new Set<() => void>()

/**
 * Like React.lazy, which remembers a failed download for good. Here
 * retryFailedParts() makes the next render download it again.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): LazyPart<P> {
  const start = () => lazy(() => load().then(
    (component) => ({ default: component }),
    (error: unknown) => {
      failed.add(reset)
      throw error
    },
  ))
  const reset = (): void => { Current = start() }
  let Current = start()
  // Reads Current on every render, so the replacement is used
  const Part = (props: P) => createElement(Current as ComponentType<P>, props)
  return Object.assign(Part, { preload: () => { load().catch(() => undefined) } })
}

export function retryFailedParts(): void {
  failed.forEach((reset) => reset())
  failed.clear()
}

/** Runs once the page has nothing better to do. Returns a function that calls it off. */
export function whenIdle(run: () => void): () => void {
  // Safari has no requestIdleCallback
  if (typeof window.requestIdleCallback !== 'function') {
    const timer = setTimeout(run, 3000)
    return () => clearTimeout(timer)
  }
  const id = window.requestIdleCallback(run, { timeout: 10_000 })
  return () => window.cancelIdleCallback(id)
}

export type PartFailure = 'offline' | 'updated' | 'broken'

/** Browsers word a failed import differently: Chrome and Firefox name the module, Safari only the script */
const DOWNLOAD_ERROR = /dynamically imported module|importing a module script|module script failed|unable to preload/i

export function isDownloadError(error: unknown): boolean {
  return error instanceof Error && DOWNLOAD_ERROR.test(error.message)
}

/** Why a part of the app could not be shown. `ping` rejects when the site can't be reached. */
export async function explainFailure(error: unknown, online: boolean, ping: () => Promise<unknown>): Promise<PartFailure> {
  if (!isDownloadError(error)) return 'broken'
  if (!online) return 'offline'
  // The browser only knows whether it has a network, not whether that network works
  return ping().then(() => 'updated' as const, () => 'offline' as const)
}
