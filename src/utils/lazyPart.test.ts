import { describe, expect, it } from 'vitest'
import { explainFailure } from './lazyPart'

const reachable = (): Promise<unknown> => Promise.resolve()
const unreachable = (): Promise<unknown> => Promise.reject(new TypeError('Failed to fetch'))

describe('explainFailure', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://example.com/assets/ExportDialog-1.js',
    'error loading dynamically imported module: https://example.com/assets/ExportDialog-1.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a.css',
  ])('recognises a failed download: %s', async (message) => {
    const error = new TypeError(message)
    expect(await explainFailure(error, false, reachable)).toBe('offline')
    expect(await explainFailure(error, true, unreachable)).toBe('offline')
    expect(await explainFailure(error, true, reachable)).toBe('updated')
  })

  it('does not blame the connection for a bug', async () => {
    expect(await explainFailure(new TypeError('x is undefined'), false, unreachable)).toBe('broken')
    expect(await explainFailure('odd', true, reachable)).toBe('broken')
  })
})
