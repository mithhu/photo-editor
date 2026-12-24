import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState } from '../types'
import { hasEdits } from './history'
import { readOldProjects, removeOldProjects, type OldProject } from './oldProjects'
import { browserLocks, type TabLocks } from './tabLocks'

const DB_NAME = 'photosai-projects'
const STORES = ['projects', 'edits', 'photos'] as const
/** Ids of projects whose deletion has not finished yet */
const DISCARDED_KEY = 'photosai-discarded'

/** Projects kept for people who closed the page. The oldest go first. */
export const MAX_SAVED_PROJECTS = 5
/** Characters of photo data those may take together */
const PHOTO_BUDGET = 400_000_000

export interface Project {
  imageSrc: string
  originalImageSrc: string
  editState: EditState
}

/** A saved project without its photos and edits, for a list */
export interface SavedProject {
  id: string
  savedAt: number
  edited: boolean
  /** Characters of photo data */
  size: number
  /** Small picture as a data URL, if one could be made */
  thumbnail: string | null
}

export interface ProjectStore {
  /** Projects that are not open in any tab, newest first. Forgets the oldest if there are too many. */
  list: () => Promise<SavedProject[]>
  /** Continue a saved project in this tab. Null when it is gone. */
  open: (id: string) => Promise<Project | null>
  /** Save the project open in this tab. The write starts at once, so it also works while the page closes. */
  save: (project: Project, thumbnail?: string | null) => Promise<void>
  /** Delete a listed project, unless it was opened in another tab meanwhile */
  discard: (id: string) => Promise<void>
  /** Delete the project open in this tab. The next save starts a new one. */
  clear: () => Promise<void>
}

export interface ProjectStoreSources {
  indexedDB: () => IDBFactory
  localStorage: () => Storage
  locks: TabLocks
}

interface SavedPhotos {
  current: string
  original: string
}

const browserSources: ProjectStoreSources = {
  indexedDB: () => window.indexedDB,
  localStorage: () => window.localStorage,
  locks: browserLocks,
}

const newestFirst = (a: SavedProject, b: SavedProject): number => b.savedAt - a.savedAt
const lockName = (id: string): string => `photosai-project:${id}`

export function isEdited({ imageSrc, originalImageSrc, editState }: Project): boolean {
  return imageSrc !== originalImageSrc || hasEdits(editState, INITIAL_EDIT_STATE)
}

/** Which of these projects (newest first) to forget. The newest always stays. */
export function projectsToForget(projects: readonly SavedProject[]): SavedProject[] {
  let kept = 0
  let size = 0
  return projects.filter((project, i) => {
    size += project.size
    const keep = i === 0 || (project.edited && kept < MAX_SAVED_PROJECTS && size <= PHOTO_BUDGET)
    if (keep) kept++
    else size -= project.size
    return !keep
  })
}

function withoutTransient(editState: EditState): Partial<EditState> {
  const saved: Partial<EditState> = { ...editState }
  delete saved.selectionMask
  delete saved.selectionSize
  delete saved.drawingMode
  delete saved.healSource
  return saved
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, 1)
    let blocked = false
    request.onupgradeneeded = () => {
      for (const name of STORES) request.result.createObjectStore(name)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      blocked = true
      reject(new Error('Storage is in use by another tab'))
    }
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result))
  })
}

type Stores = Record<typeof STORES[number], IDBObjectStore>

export function createProjectStore(sources: ProjectStoreSources = browserSources): ProjectStore {
  let database: Promise<IDBDatabase> | null = null
  let queue: Promise<unknown> = Promise.resolve()
  /** The project open in this tab */
  let mine: { id: string; release: () => void; thumbnail: string | null } | null = null
  /** Photos of that project as stored, so they are only written when they change */
  let written: SavedPhotos | null = null
  /** Opened from its old place because it could not be moved. It goes once a save works. */
  let unmoved: OldProject | null = null

  const connect = (): Promise<IDBDatabase> => {
    if (database) return database
    const forget = (): void => {
      database = null
      // The database may have been deleted, so the next save writes everything
      written = null
    }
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
  const transact = async <T>(mode: IDBTransactionMode, work: (stores: Stores) => () => T): Promise<T> => {
    const db = await connect()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORES, mode)
      transaction.onabort = () => reject(transaction.error ?? new Error('Saving was interrupted'))
      try {
        const getResult = work({
          projects: transaction.objectStore('projects'),
          edits: transaction.objectStore('edits'),
          photos: transaction.objectStore('photos'),
        })
        transaction.oncomplete = () => resolve(getResult())
        // A closing page gets no more callbacks, so don't wait for one to finish the write
        if (mode === 'readwrite') transaction.commit?.()
      } catch (error) {
        reject(error)
        transaction.abort()
      }
    })
  }

  /** One at a time and in order, so a slow save can't land after a clear */
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const result = queue.then(job)
    queue = result.catch(() => undefined)
    return result
  }

  const put = ({ projects, edits, photos }: Stores, project: Project, about: Pick<SavedProject, 'id' | 'savedAt' | 'thumbnail'>, withPhotos: boolean): void => {
    const { imageSrc, originalImageSrc } = project
    const size = imageSrc.length + (originalImageSrc === imageSrc ? 0 : originalImageSrc.length)
    projects.put({ ...about, edited: isEdited(project), size } satisfies SavedProject, about.id)
    edits.put(withoutTransient(project.editState), about.id)
    if (withPhotos) photos.put({ current: imageSrc, original: originalImageSrc } satisfies SavedPhotos, about.id)
  }

  const remove = (id: string): Promise<void> => transact('readwrite', (stores) => {
    for (const name of STORES) stores[name].delete(id)
    return () => undefined
  })

  /** Deletes a project unless a tab has it open */
  const removeClosed = async (id: string): Promise<void> => {
    const release = await sources.locks.hold(lockName(id))
    if (!release) return
    try {
      await remove(id)
    } finally {
      release()
    }
  }

  const readDiscarded = (): string[] => {
    try {
      const ids: unknown = JSON.parse(sources.localStorage().getItem(DISCARDED_KEY) ?? '[]')
      return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
    } catch {
      return []
    }
  }

  const writeDiscarded = (ids: string[]): void => {
    try {
      if (ids.length > 0) sources.localStorage().setItem(DISCARDED_KEY, JSON.stringify(ids))
      else sources.localStorage().removeItem(DISCARDED_KEY)
    } catch { /* Then a deletion that is cut short is not finished later */ }
  }

  /** Noted at once, because closing the page can cut the deletion itself short. `list` then finishes it. */
  const noteDiscarded = (id: string): void => writeDiscarded([...readDiscarded().filter((other) => other !== id), id])

  const forgetDiscarded = (id: string): void => {
    const ids = readDiscarded()
    if (ids.includes(id)) writeDiscarded(ids.filter((other) => other !== id))
  }

  const discard = async (id: string): Promise<void> => {
    const old = (await readOldProjects(sources)).find((o) => o.id === id)
    if (old) await removeOldProjects(sources, old.source)
    await removeClosed(id)
    forgetDiscarded(id)
  }

  /** Bring over what earlier versions of the app saved. Returns what could not be moved; it stays where it is. */
  const moveOldProjects = async (): Promise<OldProject[]> => {
    const failed: OldProject[] = []
    for (const old of await readOldProjects(sources)) {
      try {
        await transact('readwrite', (stores) => {
          put(stores, old.project, { id: old.id, savedAt: old.savedAt, thumbnail: null }, true)
          return () => undefined
        })
        await removeOldProjects(sources, old.source)
      } catch {
        failed.push(old)
      }
    }
    return failed
  }

  const list = async (): Promise<SavedProject[]> => {
    // One that can't be deleted must not hide the others
    for (const id of readDiscarded()) await discard(id).catch(() => undefined)
    const unmovable = (await moveOldProjects()).map(({ id, savedAt, project }): SavedProject =>
      ({ id, savedAt, edited: isEdited(project), size: project.imageSrc.length, thumbnail: null }))
    try {
      const all = await transact('readonly', ({ projects }) => {
        const request = projects.getAll()
        return () => request.result as SavedProject[]
      })
      const open = await sources.locks.held()
      const closed = all.filter(({ id }) => id !== mine?.id && !open.has(lockName(id))).sort(newestFirst)
      const forgotten = projectsToForget(closed)
      for (const { id } of forgotten) await removeClosed(id)
      return [...closed.filter((project) => !forgotten.includes(project)), ...unmovable].sort(newestFirst)
    } catch (error) {
      if (unmovable.length === 0) throw error
      return unmovable
    }
  }

  const startProject = async (): Promise<NonNullable<typeof mine>> => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    written = null
    return { id, release: await sources.locks.hold(lockName(id)) ?? (() => undefined), thumbnail: null }
  }

  const open = async (id: string): Promise<Project | null> => {
    const release = await sources.locks.hold(lockName(id))
    try {
      const [about, edits, photos] = await transact('readonly', (stores) => {
        const requests = [stores.projects.get(id), stores.edits.get(id), stores.photos.get(id)]
        return () => requests.map((request): unknown => request.result)
      }) as [SavedProject | undefined, Partial<EditState> | undefined, SavedPhotos | undefined]
      if (about && photos) {
        forgetDiscarded(id)
        mine?.release()
        // Just opened in another tab: continue with a copy, so the two don't overwrite each other
        mine = release ? { id, release, thumbnail: about.thumbnail } : await startProject()
        written = release ? photos : null
        return { imageSrc: photos.current, originalImageSrc: photos.original, editState: { ...INITIAL_EDIT_STATE, ...edits } }
      }
    } catch { /* storage is off, but an old copy may still be readable */ }
    release?.()
    unmoved = (await readOldProjects(sources)).find((old) => old.id === id) ?? null
    return unmoved?.project ?? null
  }

  const save = async (project: Project, thumbnail: string | null): Promise<void> => {
    mine ??= await startProject()
    const { id } = mine
    if (thumbnail) mine.thumbnail = thumbnail
    const about = { id, savedAt: Date.now(), thumbnail: mine.thumbnail }
    // Connecting can find out that the stored photos are gone
    await connect()
    const samePhotos = written?.current === project.imageSrc && written.original === project.originalImageSrc
    await transact('readwrite', (stores) => {
      put(stores, project, about, !samePhotos)
      return () => undefined
    })
    written = { current: project.imageSrc, original: project.originalImageSrc }
    if (unmoved) await removeOldProjects(sources, unmoved.source)
    unmoved = null
  }

  return {
    list: () => enqueue(list),
    open: (id) => enqueue(() => open(id)),
    save: (project, thumbnail = null) => enqueue(() => save(project, thumbnail)),
    discard: (id) => {
      noteDiscarded(id)
      return enqueue(() => discard(id))
    },
    clear: () => {
      if (mine) noteDiscarded(mine.id)
      return enqueue(async () => {
        if (unmoved) await removeOldProjects(sources, unmoved.source)
        unmoved = null
        if (!mine) return
        const { id, release } = mine
        mine = null
        written = null
        try {
          await remove(id)
          forgetDiscarded(id)
        } finally {
          release()
        }
      })
    },
  }
}
