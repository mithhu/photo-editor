import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import type { EditState } from '../types'
import { createProjectStore, MAX_SAVED_PROJECTS, projectsToForget, type Project, type ProjectStore, type SavedProject } from './projectStore'

const LEGACY_KEY = 'photosai-project'

let factory: IDBFactory
let legacy: Map<string, string>
/** Name → tab holding it */
let locks: Map<string, number>
let tabs = 0

interface Tab extends ProjectStore {
  close: () => void
}

function newTab(indexedDB: () => IDBFactory = () => factory): Tab {
  const tab = ++tabs
  const localStorage = {
    getItem: (key: string) => legacy.get(key) ?? null,
    setItem: (key: string, value: string) => { legacy.set(key, value) },
    removeItem: (key: string) => { legacy.delete(key) },
  } as Storage
  const store = createProjectStore({
    indexedDB,
    localStorage: () => localStorage,
    locks: {
      hold: async (name) => {
        if (locks.has(name)) return null
        locks.set(name, tab)
        return () => { locks.delete(name) }
      },
      held: async () => new Set(locks.keys()),
    },
  })
  return { ...store, close: () => locks.forEach((owner, name) => { if (owner === tab) locks.delete(name) }) }
}

const edits = (changes: Partial<EditState>): EditState => ({ ...INITIAL_EDIT_STATE, ...changes })

function project(changes: Partial<Project> = {}): Project {
  return { imageSrc: 'photo', originalImageSrc: 'photo', editState: INITIAL_EDIT_STATE, ...changes }
}

/** An edited project of its own photo */
const work = (photo: string, contrast = 2): Project => project({ imageSrc: photo, originalImageSrc: photo, editState: edits({ contrast }) })

async function saveAndClose(saved: Project): Promise<void> {
  const tab = newTab()
  await tab.save(saved)
  tab.close()
}

async function openNewest(tab: ProjectStore = newTab()): Promise<Project | null> {
  const [newest] = await tab.list()
  return newest ? tab.open(newest.id) : null
}

async function openAll(): Promise<(string | undefined)[]> {
  const tab = newTab()
  const all: (string | undefined)[] = []
  for (const { id } of await tab.list()) all.push((await tab.open(id))?.imageSrc)
  tab.close()
  return all
}

const failing = (): IDBFactory => { throw new Error('storage is off') }

beforeEach(() => {
  factory = new IDBFactory()
  legacy = new Map()
  locks = new Map()
  vi.restoreAllMocks()
  let now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => ++now)
})

describe('project store', () => {
  it('has nothing to restore at first', async () => {
    expect(await newTab().list()).toEqual([])
  })

  it('restores the photos and edits, without tool state', async () => {
    const mask = new Uint8Array([1, 2, 3, 4]).buffer
    const editState = edits({
      brightness: 1.3,
      retouch: [{ type: 'selection', op: 'erase', mask, width: 2, height: 2 }],
      selectionMask: mask,
      selectionSize: { w: 2, h: 2 },
      drawingMode: 'wand',
      healSource: { x: 0.1, y: 0.2 },
    })
    await saveAndClose(project({ imageSrc: 'edited', originalImageSrc: 'original', editState }))
    expect(await openNewest()).toMatchObject({
      imageSrc: 'edited',
      originalImageSrc: 'original',
      editState: { ...editState, selectionMask: null, selectionSize: null, drawingMode: null, healSource: null },
    })
  })

  it('writes the photo only when it changes', async () => {
    const tab = newTab()
    await tab.save(project(), 'small')
    const put = vi.spyOn(IDBObjectStore.prototype, 'put')
    await tab.save(work('photo'))
    expect(put).toHaveBeenCalledTimes(2)
    put.mockClear()
    await tab.save(project({ imageSrc: 'upscaled' }))
    expect(put).toHaveBeenCalledTimes(3)
    tab.close()
    expect(await newTab().list()).toMatchObject([{ edited: true, thumbnail: 'small' }])
  })

  it('keeps a project for each tab and offers those that are closed, newest first', async () => {
    const [a, b] = [newTab(), newTab()]
    await a.save(work('a'))
    await b.save(work('b'))
    await a.save(work('a', 3))
    expect(await newTab().list()).toEqual([])
    b.close()
    expect(await openAll()).toEqual(['b'])
    a.close()
    expect(await openAll()).toEqual(['a', 'b'])
  })

  it('continues a reopened project instead of adding another', async () => {
    await saveAndClose(work('a'))
    const tab = newTab()
    await openNewest(tab)
    await tab.save(work('a', 3))
    tab.close()
    expect(await newTab().list()).toHaveLength(1)
    expect((await openNewest())?.editState.contrast).toBe(3)
  })

  it('opens a copy when another tab was faster', async () => {
    await saveAndClose(work('a'))
    const [first, second] = [newTab(), newTab()]
    const [{ id }] = await first.list()
    await first.open(id)
    expect((await second.open(id))?.imageSrc).toBe('a')
    await first.save(project({ imageSrc: 'a-first', originalImageSrc: 'a' }))
    await second.save(work('a', 5))
    first.close()
    second.close()
    expect(await openAll()).toEqual(['a', 'a-first'])
  })

  it('does not delete a project that another tab just opened', async () => {
    await saveAndClose(work('a'))
    const [first, second] = [newTab(), newTab()]
    const [{ id }] = await second.list()
    await first.open(id)
    await second.discard(id)
    first.close()
    expect(await openAll()).toEqual(['a'])
    await second.discard(id)
    expect(await openAll()).toEqual([])
  })

  /** A tab whose page closes before the browser gets to its next storage request */
  function interruptedTab(): Tab & { interrupt: () => void } {
    let interrupted = false
    const never = { open: () => ({}) } as unknown as IDBFactory
    const tab = newTab(() => (interrupted ? never : factory))
    return { ...tab, interrupt: () => { interrupted = true } }
  }

  it('finishes a discard that was cut short by closing the page', async () => {
    await saveAndClose(work('a'))
    await saveAndClose(work('b'))
    const tab = interruptedTab()
    const [{ id }] = await tab.list()
    tab.interrupt()
    void tab.discard(id)
    tab.close()
    expect(await openAll()).toEqual(['a'])
    expect(legacy.size).toBe(0)
  })

  it('finishes a clear that failed the first time', async () => {
    const tab = newTab()
    await tab.save(work('a'))
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementationOnce(() => { throw new Error('interrupted') })
    await expect(tab.clear()).rejects.toThrow('interrupted')
    expect(await openAll()).toEqual([])
    expect(legacy.size).toBe(0)
  })

  it('stays cleared when a save was still running, and leaves other projects alone', async () => {
    await saveAndClose(work('other'))
    const tab = newTab()
    const saving = tab.save(work('a'))
    await tab.clear()
    await saving
    expect(await openAll()).toEqual(['other'])
  })

  it('reports failures and works again afterwards', async () => {
    let off = true
    const tab = newTab(() => (off ? failing() : factory))
    await expect(tab.save(project())).rejects.toThrow('storage is off')
    off = false
    await tab.save(project())
    tab.close()
    expect(await openNewest()).not.toBeNull()
  })

  it('stores nothing when one part fails', async () => {
    const tab = newTab()
    await tab.save(work('a'))
    const { put } = IDBObjectStore.prototype
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value, key) {
      if (this.name === 'photos') throw new Error('full')
      return Reflect.apply(put, this, [value, key])
    })
    await expect(tab.save(work('b', 3))).rejects.toThrow('full')
    vi.mocked(IDBObjectStore.prototype.put).mockRestore()
    tab.close()
    expect(await openNewest()).toMatchObject({ imageSrc: 'a', editState: { contrast: 2 } })
  })

  it('writes everything again after the database was deleted', async () => {
    const tab = newTab()
    await tab.save(project())
    await new Promise<void>((resolve, reject) => {
      const request = factory.deleteDatabase('photosai-projects')
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    await tab.save(project())
    tab.close()
    expect(await openNewest()).toMatchObject({ imageSrc: 'photo', originalImageSrc: 'photo' })
  })
})

describe('forgetting old projects', () => {
  const saved = (id: string, changes: Partial<SavedProject> = {}): SavedProject => ({ id, savedAt: 0, edited: true, size: 1, thumbnail: null, ...changes })
  const forgotten = (projects: SavedProject[]): string[] => projectsToForget(projects).map(({ id }) => id)

  it('keeps the newest ones', async () => {
    for (let i = 0; i < MAX_SAVED_PROJECTS + 2; i++) await saveAndClose(work(`photo-${i}`))
    expect(await newTab().list()).toHaveLength(MAX_SAVED_PROJECTS)
    expect(await openAll()).toEqual(['photo-6', 'photo-5', 'photo-4', 'photo-3', 'photo-2'])
  })

  it('drops photos nobody edited, except the newest', () => {
    expect(forgotten([saved('a', { edited: false }), saved('b'), saved('c', { edited: false }), saved('d')])).toEqual(['c'])
  })

  it('limits the space they take, but always keeps the newest', () => {
    expect(forgotten([saved('a', { size: 1e9 }), saved('b')])).toEqual(['b'])
    expect(forgotten([saved('a', { size: 1e8 }), saved('b', { size: 5e8 }), saved('c', { size: 1e8 })])).toEqual(['b'])
  })
})

/** What the version before this one wrote */
async function saveOldDatabase(values: Record<string, unknown>): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('photosai', 1)
    request.onupgradeneeded = () => { request.result.createObjectStore('project') }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const transaction = db.transaction('project', 'readwrite')
  for (const [key, value] of Object.entries(values)) transaction.objectStore('project').put(value, key)
  await new Promise<void>((resolve) => { transaction.oncomplete = () => resolve() })
  db.close()
}

describe('work saved by earlier versions', () => {
  const local = JSON.stringify({
    imageSrc: 'old-photo',
    savedAt: 5,
    editState: { brightness: 1.4, selectionMask: { 0: 1 }, selectionSize: { w: 1, h: 1 }, lut: { size: 1, data: { 0: 0.5, 1: 1, 2: 0 } } },
  })
  const database = { photo: 'db-photo', original: 'db-original', token: 't', edits: { editState: { contrast: 2 }, savedAt: 7 } }

  it('moves over from localStorage once', async () => {
    legacy.set(LEGACY_KEY, local)
    const loaded = await openNewest()
    expect(loaded).toMatchObject({ imageSrc: 'old-photo', originalImageSrc: 'old-photo', editState: { brightness: 1.4, contrast: 1, selectionMask: null, selectionSize: null } })
    expect(loaded?.editState.lut).toEqual({ size: 1, data: new Float32Array([0.5, 1, 0]) })
    expect(legacy.has(LEGACY_KEY)).toBe(false)
  })

  it('stays, and still opens, when it cannot be moved', async () => {
    legacy.set(LEGACY_KEY, local)
    const tab = newTab(failing)
    expect(await openNewest(tab)).toMatchObject({ imageSrc: 'old-photo' })
    await expect(tab.save(project())).rejects.toThrow()
    expect(legacy.has(LEGACY_KEY)).toBe(true)
  })

  it('moves over from the shared database, with the edits saved last', async () => {
    await saveOldDatabase({ ...database, leaving: { token: 't', editState: { contrast: 3 }, savedAt: 8 } })
    const tab = newTab()
    expect(await tab.list()).toMatchObject([{ savedAt: 8, edited: true }])
    expect(await openNewest(tab)).toMatchObject({ imageSrc: 'db-photo', originalImageSrc: 'db-original', editState: { contrast: 3 } })
    expect((await factory.databases()).map(({ name }) => name)).toEqual(['photosai-projects'])
  })

  it('ignores edits that belong to another photo', async () => {
    await saveOldDatabase({ ...database, leaving: { token: 'other', editState: { contrast: 3 }, savedAt: 8 } })
    expect((await openNewest())?.editState.contrast).toBe(2)
  })

  it('is kept next to newer work', async () => {
    await saveOldDatabase(database)
    legacy.set(LEGACY_KEY, local)
    await saveAndClose(work('new'))
    expect(await openAll()).toEqual(['new', 'db-photo', 'old-photo'])
  })

  it('does not leave an empty database behind', async () => {
    await newTab().list()
    expect((await factory.databases()).map(({ name }) => name)).toEqual(['photosai-projects'])
  })
})
