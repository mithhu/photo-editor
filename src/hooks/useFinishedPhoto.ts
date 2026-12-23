import { useCallback, useState } from 'react'
import { usePhotoWork } from '../state/photoWork'
import { usePrepared, type Prepared } from '../utils/usePrepared'
import type { RenderOptions } from '../render/renderImage'

export type PhotoWork = NonNullable<ReturnType<typeof usePhotoWork>>

export interface FinishedPhoto<T> extends Prepared<T> {
  /** Work on the photo that is being waited for */
  waitingFor: PhotoWork | null
  stopWaiting: () => void
}

/**
 * usePrepared for the open photo: first waits for object removal and AI tools, and
 * prepares again when `version`, the photo and its edits, changes.
 */
export function useFinishedPhoto<T>(prepare: (options: RenderOptions) => Promise<T>, version: object): FinishedPhoto<T> {
  const work = usePhotoWork()
  const [impatient, setImpatient] = useState<boolean>(false)
  const stopWaiting = useCallback(() => setImpatient(true), [])
  const waitingFor = impatient ? null : work
  return { ...usePrepared(waitingFor ? null : prepare, version), waitingFor, stopWaiting }
}
