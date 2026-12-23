import { useCallback, useEffect, useRef, useState } from 'react'
import { hasEdits } from '../state/history'
import { createProjectStore, type Project, type ProjectStore } from '../state/projectStore'
import type { EditState } from '../types'

const SAVE_DELAY = 1000

const projectStore = createProjectStore()

export type SaveState =
  | { status: 'idle' | 'saving' | 'saved' }
  | { status: 'failed'; message: string }

export interface UseProjectSaveReturn {
  saveState: SaveState
  /** False until we know whether there is a savedProject to offer, for half a second at most */
  saveChecked: boolean
  /** Work left over from an earlier visit; null until the browser has looked it up */
  savedProject: Project | null
  dismissSavedProject: () => void
  /** Delete the save, including any change still waiting to be written */
  clear: () => void
}

function describeFailure(error: unknown): string {
  const isFull = error instanceof DOMException && error.name === 'QuotaExceededError'
  return isFull
    ? 'Not saved: your browser is out of storage. Export to keep your work.'
    : 'Not saved: your browser is not letting us store your work. Export to keep it.'
}

export function useProjectSave(
  imageSrc: string | null,
  originalImageSrc: string | null,
  editState: EditState,
  store: ProjectStore = projectStore
): UseProjectSaveReturn {
  const [saveState, setSaveState] = useState<SaveState>({ status: 'idle' })
  const [savedProject, setSavedProject] = useState<Project | null>(null)
  const [saveChecked, setSaveChecked] = useState<boolean>(false)
  const latestRef = useRef<Project | null>(null)
  const unsavedRef = useRef<boolean>(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const saveNow = useCallback(async (leaving: boolean): Promise<void> => {
    clearTimeout(timerRef.current)
    const project = latestRef.current
    if (!project || !unsavedRef.current) return
    unsavedRef.current = false
    try {
      if (leaving) await store.saveBeforeLeaving(project)
      // Still here after a quick save: do a full one, which also notices if another tab replaced the project
      if (latestRef.current === null) return
      await store.save(project)
      if (latestRef.current && !unsavedRef.current) setSaveState({ status: 'saved' })
    } catch (error: unknown) {
      if (!latestRef.current) return
      unsavedRef.current = true
      setSaveState({ status: 'failed', message: describeFailure(error) })
    }
  }, [store])

  const clear = useCallback((): void => {
    clearTimeout(timerRef.current)
    latestRef.current = null
    unsavedRef.current = false
    setSaveState({ status: 'idle' })
    setSavedProject(null)
    // If storage is off there is no save to delete
    store.clear().catch(() => undefined)
  }, [store])

  const dismissSavedProject = useCallback((): void => setSavedProject(null), [])

  useEffect(() => {
    let cancelled = false
    store.load().then(
      (project) => { if (!cancelled && !latestRef.current) setSavedProject(project) },
      // Nothing can be restored; the first save will show the "Not saved" notice
      () => undefined
    ).finally(() => { if (!cancelled) setSaveChecked(true) })
    const timer = setTimeout(() => setSaveChecked(true), 500)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [store])

  useEffect(() => {
    if (!imageSrc || !originalImageSrc) return
    const previous = latestRef.current
    latestRef.current = { imageSrc, originalImageSrc, editState }
    const changed = previous?.imageSrc !== imageSrc
      || previous.originalImageSrc !== originalImageSrc
      || hasEdits(previous.editState, editState)
    if (!changed) return
    unsavedRef.current = true
    setSaveState((s) => (s.status === 'failed' ? s : { status: 'saving' }))
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => void saveNow(false), SAVE_DELAY)
  }, [imageSrc, originalImageSrc, editState, saveNow])

  useEffect(() => {
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') void saveNow(true)
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      clearTimeout(timerRef.current)
    }
  }, [saveNow])

  return { saveState, saveChecked, savedProject, dismissSavedProject, clear }
}
