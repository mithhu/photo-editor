import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { hasEdits } from '../state/history'
import { createProjectStore, type Project, type ProjectStore, type SavedProject } from '../state/projectStore'
import type { EditState } from '../types'

const SAVE_DELAY = 1000
/** See public/sw.js */
const MODEL_CACHE = 'photosai-models'

const projectStore = createProjectStore()

export type SaveState =
  | { status: 'idle' | 'saving' | 'saved' }
  | { status: 'failed'; message: string }

export interface UseProjectSaveReturn {
  saveState: SaveState
  /** False until we know whether there are savedProjects to offer, for half a second at most */
  saveChecked: boolean
  /** Work left over from earlier visits and closed tabs, newest first */
  savedProjects: SavedProject[]
  /** Continue one of the savedProjects in this tab. Null when it can't be opened. */
  openSaved: (id: string) => Promise<Project | null>
  discardSaved: (id: string) => void
  /** Delete the open project's save, including any change still waiting to be written */
  clear: () => void
  /** Save now. False when that failed. */
  flush: () => Promise<boolean>
  /** Reload without the browser asking about unsaved work */
  reload: () => void
}

const isFull = (error: unknown): boolean => error instanceof DOMException && error.name === 'QuotaExceededError'

function describeFailure(error: unknown): string {
  return isFull(error)
    ? 'Not saved: your browser is out of storage. Export to keep your work.'
    : 'Not saved: your browser is not letting us store your work. Export to keep it.'
}

export function useProjectSave(
  imageSrc: string | null,
  originalImageSrc: string | null,
  editState: EditState,
  makeThumbnail: () => string | null,
  store: ProjectStore = projectStore
): UseProjectSaveReturn {
  const [saveState, setSaveState] = useState<SaveState>({ status: 'idle' })
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([])
  const [saveChecked, setSaveChecked] = useState<boolean>(false)
  const latestRef = useRef<Project | null>(null)
  const unsavedRef = useRef<boolean>(false)
  const savingRef = useRef<Promise<boolean>>(Promise.resolve(true))
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const reloadingRef = useRef<boolean>(false)

  const write = useCallback(async (project: Project): Promise<boolean> => {
    try {
      const thumbnail = makeThumbnail()
      try {
        await store.save(project, thumbnail)
      } catch (error: unknown) {
        // Downloaded AI models can be fetched again, someone's work can't
        if (!isFull(error) || !('caches' in window) || !await caches.delete(MODEL_CACHE)) throw error
        await store.save(project, thumbnail)
      }
      if (latestRef.current && !unsavedRef.current) setSaveState({ status: 'saved' })
      return true
    } catch (error: unknown) {
      if (!latestRef.current) return true
      unsavedRef.current = true
      setSaveState({ status: 'failed', message: describeFailure(error) })
      return false
    }
  }, [store, makeThumbnail])

  const saveNow = useCallback((): Promise<boolean> => {
    clearTimeout(timerRef.current)
    if (latestRef.current && unsavedRef.current) {
      unsavedRef.current = false
      savingRef.current = write(latestRef.current)
    }
    return savingRef.current
  }, [write])

  const flush = useCallback(async (): Promise<boolean> => {
    // Again if something changed while saving
    while (await saveNow()) if (!unsavedRef.current) return true
    return false
  }, [saveNow])

  const reload = useCallback((): void => {
    reloadingRef.current = true
    window.location.reload()
  }, [])

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const projects = await store.list()
      if (!latestRef.current) setSavedProjects(projects)
    } catch { /* Nothing can be restored; the first save will show the "Not saved" notice */ }
  }, [store])

  const clear = useCallback((): void => {
    clearTimeout(timerRef.current)
    latestRef.current = null
    unsavedRef.current = false
    savingRef.current = Promise.resolve(true)
    setSaveState({ status: 'idle' })
    // If storage is off there is no save to delete
    store.clear().catch(() => undefined)
    void refresh()
  }, [store, refresh])

  const openSaved = useCallback(async (id: string): Promise<Project | null> => {
    const project = await store.open(id).catch(() => null)
    if (!project) void refresh()
    return project
  }, [store, refresh])

  const discardSaved = useCallback((id: string): void => {
    setSavedProjects((projects) => projects.filter((project) => project.id !== id))
    store.discard(id).catch(() => undefined)
  }, [store])

  useEffect(() => {
    void refresh().finally(() => setSaveChecked(true))
    const timer = setTimeout(() => setSaveChecked(true), 500)
    return () => clearTimeout(timer)
  }, [refresh])

  // Before the screen updates: a slow redraw must not leave a moment in which closing the tab loses the edit
  useLayoutEffect(() => {
    if (!imageSrc || !originalImageSrc) return
    const previous = latestRef.current
    latestRef.current = { imageSrc, originalImageSrc, editState }
    const changed = previous?.imageSrc !== imageSrc
      || previous.originalImageSrc !== originalImageSrc
      || hasEdits(previous.editState, editState)
    if (!changed) return
    unsavedRef.current = true
    setSavedProjects([])
    setSaveState((s) => (s.status === 'failed' ? s : { status: 'saving' }))
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => void saveNow(), SAVE_DELAY)
  }, [imageSrc, originalImageSrc, editState, saveNow])

  useEffect(() => {
    const handleVisibility = (): void => {
      if (document.visibilityState === 'hidden') void saveNow()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      clearTimeout(timerRef.current)
    }
  }, [saveNow])

  const hasUnsaved = saveState.status === 'saving' || saveState.status === 'failed'
  useLayoutEffect(() => {
    if (!hasUnsaved) return
    const warn = (e: BeforeUnloadEvent): void => {
      if (reloadingRef.current) return
      void saveNow()
      e.preventDefault()
      // Safari and older browsers only look at this
      e.returnValue = 'unsaved'
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsaved, saveNow])

  return { saveState, saveChecked, savedProjects, openSaved, discardSaved, clear, flush, reload }
}
