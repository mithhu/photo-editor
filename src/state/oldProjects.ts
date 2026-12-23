/**
 * Work saved by earlier versions of the app. They kept one project for all tabs, first
 * in localStorage and later in a database of its own.
 */
import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState } from '../types'
import type { Project, ProjectStoreSources } from './projectStore'

const DB_NAME = 'photosai'
const STORE_NAME = 'project'
const LOCAL_KEY = 'photosai-project'

type Source = 'localStorage' | 'database'
type Sources = Pick<ProjectStoreSources, 'indexedDB' | 'localStorage'>

export interface OldProject {
  /** The same every time it is read */
  id: string
  source: Source
  savedAt: number
  project: Project
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readLocal(sources: Sources): OldProject | null {
  try {
    const saved: unknown = JSON.parse(sources.localStorage().getItem(LOCAL_KEY) ?? 'null')
    if (!isRecord(saved) || typeof saved.imageSrc !== 'string' || !isRecord(saved.editState)) return null
    // blob: links died with the page that made them
    if (!saved.imageSrc || saved.imageSrc.startsWith('blob:')) return null
    const editState = { ...INITIAL_EDIT_STATE, ...saved.editState }
    // JSON turned typed arrays into plain objects
    if (isRecord(editState.lut) && isRecord(editState.lut.data)) {
      editState.lut = { ...editState.lut, data: Float32Array.from(Object.values(editState.lut.data), Number) }
    }
    const savedAt = Number(saved.savedAt) || 0
    return {
      id: `old-local-${savedAt}`,
      source: 'localStorage',
      savedAt,
      project: {
        imageSrc: saved.imageSrc,
        originalImageSrc: saved.imageSrc,
        editState: { ...editState, selectionMask: null, selectionSize: null, drawingMode: null, healSource: null },
      },
    }
  } catch {
    return null
  }
}

/** Null when the database is not there, without creating it */
function openExisting(factory: IDBFactory): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const request = factory.open(DB_NAME)
    request.onupgradeneeded = () => request.transaction?.abort()
    request.onerror = () => resolve(null)
    request.onsuccess = () => resolve(request.result)
  })
}

interface SavedEdits {
  editState: Partial<EditState>
  savedAt: number
}

async function readDatabase(sources: Sources): Promise<OldProject | null> {
  let db: IDBDatabase | null = null
  try {
    db = await openExisting(sources.indexedDB())
    if (!db?.objectStoreNames.contains(STORE_NAME)) return null
    const transaction = db.transaction(STORE_NAME, 'readonly')
    const store = transaction.objectStore(STORE_NAME)
    const requests = ['photo', 'original', 'token', 'edits', 'leaving'].map((key) => store.get(key))
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error)
    })
    const [photo, original, token, edits, leaving] = requests.map((request): unknown => request.result)
    if (typeof photo !== 'string' || typeof original !== 'string' || typeof token !== 'string') return null
    // The second is what was saved while leaving the page, and only counts for the same photo
    const regular = edits as SavedEdits | undefined
    const last = leaving as SavedEdits & { token: string } | undefined
    const saved = last?.token === token && last.savedAt >= (regular?.savedAt ?? 0) ? last : regular
    return {
      id: `old-${token}`,
      source: 'database',
      savedAt: saved?.savedAt ?? 0,
      project: { imageSrc: photo, originalImageSrc: original, editState: { ...INITIAL_EDIT_STATE, ...saved?.editState } },
    }
  } catch {
    return null
  } finally {
    db?.close()
  }
}

export async function readOldProjects(sources: Sources): Promise<OldProject[]> {
  return [await readDatabase(sources), readLocal(sources)].filter((old) => old !== null)
}

export async function removeOldProjects(sources: Sources, source: Source): Promise<void> {
  if (source === 'localStorage') {
    sources.localStorage().removeItem(LOCAL_KEY)
    return
  }
  await new Promise<void>((resolve, reject) => {
    const request = sources.indexedDB().deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    // Deleted as soon as the other tab lets go
    request.onblocked = () => resolve()
  })
}
