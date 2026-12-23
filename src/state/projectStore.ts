import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState } from '../types'

const DB_NAME = 'photosai'
const STORE_NAME = 'project'
const LEGACY_KEY = 'photosai-project'

export interface Project {
  imageSrc: string
  originalImageSrc: string
  editState: EditState
}

export interface ProjectStore {
  load: () => Promise<Project | null>
  save: (project: Project) => Promise<void>
  /** Quickest possible save, for when the page may be about to close */
  saveBeforeLeaving: (project: Project) => Promise<void>
  clear: () => Promise<void>
}

/** Kept apart from the photo, so the photo is only written when it changes */
interface SavedEdits {
  editState: Partial<EditState>
  savedAt: number
}

interface SavedPhoto {
  /** Tells a tab whether the stored photo is still the one it wrote */
  token: string
  imageSrc: string
}

type StoredKey = 'photo' | 'token' | 'original' | 'edits' | 'leaving'

/** Edits written while leaving, valid only for the photo with this token */
interface LeavingEdits extends SavedEdits {
  token: string
}

interface ProjectStoreSources {
  indexedDB: () => IDBFactory
  localStorage: () => Storage
}

const browserSources: ProjectStoreSources = {
  indexedDB: () => window.indexedDB,
  localStorage: () => window.localStorage,
}

function withoutTransient(editState: EditState): Partial<EditState> {
  const saved: Partial<EditState> = { ...editState }
  delete saved.selectionMask
  delete saved.selectionSize
  delete saved.drawingMode
  delete saved.healSource
  return saved
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 1)
    let blocked = false
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE_NAME) }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Storage is in use by another tab'))
    }
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result))
  })
}

export function createProjectStore(sources: ProjectStoreSources = browserSources): ProjectStore {
  let database: Promise<IDBDatabase> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  let written: SavedPhoto & { originalImageSrc: string } | null = null

  const connect = (): Promise<IDBDatabase> => {
    if (database) return database
    const forget = (): void => { database = null }
    // Reading window.indexedDB can itself throw when storage is off
    const opening = Promise.resolve().then(() => openDatabase(sources.indexedDB())).then((db) => {
      db.onclose = forget
      db.onversionchange = () => {
        db.close()
        forget()
      }
      return db
    })
    opening.catch(forget)
    database = opening
    return opening
  }

  /** Runs `work` in one all-or-nothing transaction and waits until it is stored */
  const transact = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => () => T): Promise<T> => {
    const db = await connect()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode)
      const getResult = work(transaction.objectStore(STORE_NAME))
      transaction.oncomplete = () => resolve(getResult())
      transaction.onabort = () => reject(transaction.error ?? new Error('Saving was interrupted'))
    })
  }

  /** One at a time and in order, so a slow save can't land after a clear */
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const result = queue.then(job)
    queue = result.catch(() => undefined)
    return result
  }

  const readLegacy = (): (Project & { savedAt: number }) | null => {
    try {
      const saved: unknown = JSON.parse(sources.localStorage().getItem(LEGACY_KEY) ?? 'null')
      if (!isRecord(saved) || typeof saved.imageSrc !== 'string' || !isRecord(saved.editState)) return null
      // blob: links died with the page that made them
      if (!saved.imageSrc || saved.imageSrc.startsWith('blob:')) return null
      const editState = { ...INITIAL_EDIT_STATE, ...saved.editState }
      // JSON turned typed arrays into plain objects
      if (isRecord(editState.lut) && isRecord(editState.lut.data)) {
        editState.lut = { ...editState.lut, data: Float32Array.from(Object.values(editState.lut.data), Number) }
      }
      return {
        imageSrc: saved.imageSrc,
        originalImageSrc: saved.imageSrc,
        editState: { ...editState, selectionMask: null, selectionSize: null, drawingMode: null, healSource: null },
        savedAt: Number(saved.savedAt) || 0,
      }
    } catch {
      return null
    }
  }

  const removeLegacy = (): void => {
    try {
      sources.localStorage().removeItem(LEGACY_KEY)
    } catch { /* storage unavailable, so there is nothing to remove */ }
  }

  const write = async ({ imageSrc, originalImageSrc, editState }: Project, savedAt: number): Promise<void> => {
    const samePhoto = written?.imageSrc === imageSrc
    const sameOriginal = written?.originalImageSrc === originalImageSrc
    const token = samePhoto && sameOriginal && written ? written.token : `${Date.now()}-${Math.random()}`
    const knownToken = written?.token
    await transact('readwrite', (store) => {
      const put = (key: StoredKey, value: unknown): void => { store.put(value, key) }
      const edits: SavedEdits = { editState: withoutTransient(editState), savedAt }
      put('edits', edits)
      const stored = store.get('token')
      stored.onsuccess = () => {
        const ours = knownToken !== undefined && stored.result === knownToken
        if (!ours || !samePhoto) put('photo', imageSrc)
        if (!ours || !sameOriginal) put('original', originalImageSrc)
        if (!ours || token !== knownToken) put('token', token)
      }
      return () => undefined
    })
    written = { token, imageSrc, originalImageSrc }
    removeLegacy()
  }

  const writeBeforeLeaving = async (project: Project, savedAt: number): Promise<void> => {
    if (written?.imageSrc !== project.imageSrc || written.originalImageSrc !== project.originalImageSrc) {
      return write(project, savedAt)
    }
    const leaving: LeavingEdits = { token: written.token, editState: withoutTransient(project.editState), savedAt }
    // A closing page gets no more callbacks, so this can't check the stored token first like write() does
    await transact('readwrite', (store) => {
      store.put(leaving, 'leaving' satisfies StoredKey)
      store.transaction.commit?.()
      return () => undefined
    })
  }

  const read = async (): Promise<(Project & { savedAt: number }) | null> => {
    const [photo, original, token, edits, leaving] = await transact('readonly', (store) => {
      const requests = (['photo', 'original', 'token', 'edits', 'leaving'] satisfies StoredKey[]).map((key) => store.get(key))
      return () => requests.map((request): unknown => request.result)
    })
    if (typeof photo !== 'string' || typeof original !== 'string' || typeof token !== 'string') return null
    const regular = edits as SavedEdits | undefined
    const last = leaving as LeavingEdits | undefined
    const saved = last?.token === token && last.savedAt >= (regular?.savedAt ?? 0) ? last : regular
    written = { token, imageSrc: photo, originalImageSrc: original }
    return {
      imageSrc: photo,
      originalImageSrc: original,
      editState: { ...INITIAL_EDIT_STATE, ...saved?.editState },
      savedAt: saved?.savedAt ?? 0,
    }
  }

  const load = async (): Promise<Project | null> => {
    const legacy = readLegacy()
    try {
      const saved = await read()
      if (!legacy) return saved
      if (saved && saved.savedAt >= legacy.savedAt) {
        removeLegacy()
        return saved
      }
      await write(legacy, legacy.savedAt)
      return legacy
    } catch (error) {
      // The old copy is still there, so it can be opened even if it can't be moved
      if (legacy) return legacy
      throw error
    }
  }

  return {
    load: () => enqueue(load),
    save: (project) => enqueue(() => write(project, Date.now())),
    saveBeforeLeaving: (project) => enqueue(() => writeBeforeLeaving(project, Date.now())),
    clear: () => enqueue(async () => {
      removeLegacy()
      written = null
      await transact('readwrite', (store) => {
        store.clear()
        return () => undefined
      })
    }),
  }
}
