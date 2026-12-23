import { blobToDataUrl } from './photoCanvas'
import { downloadError } from './downloadError'

/** The library remembers a failed start for good, unless it is asked with other settings */
let attempt = 0

/** The cut-out as a data URL: unlike an object URL it needs no cleaning up, and undo and autosave can keep it. */
export async function removeBackground(imageSrc: string, onProgress: (message: string, percent: number) => void): Promise<string> {
  const config = {
    // The engine and the list of files are our own; see scripts/background-removal-files.js
    publicPath: new URL(`${import.meta.env.BASE_URL}${import.meta.env.VITE_BACKGROUND_REMOVAL_DIR}/`, window.location.href).href,
    attempt,
    progress: (key: string, current: number, total: number) => {
      onProgress(key.startsWith('fetch') ? 'Downloading the model...' : 'Removing the background...', total > 0 ? Math.round((current / total) * 100) : 0)
    },
  }

  // Loaded on demand: a normal import puts the library in the first page load
  const library = await import('@imgly/background-removal').catch((error: unknown) => { throw downloadError('Background removal', error) })
  try {
    await library.preload(config)
  } catch (error) {
    attempt++
    const started = error instanceof Error && error.message.startsWith('Failed to create session')
    throw started
      ? new Error('Background removal could not start on this device. Your photo was not changed.', { cause: error })
      : downloadError('Background removal', error)
  }
  try {
    return await blobToDataUrl(await library.removeBackground(imageSrc, config))
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    throw new Error(`Background removal failed: ${message}`, { cause: error })
  }
}
