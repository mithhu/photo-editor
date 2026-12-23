import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_EDIT_STATE } from '../constants'
import { createProjectStore, type Project, type ProjectStore } from './projectStore'

const LEGACY_KEY = 'photosai-project'

let factory: IDBFactory
let legacy: Map<string, string>

function newStore(indexedDB: () => IDBFactory = () => factory): ProjectStore {
  const localStorage = {
    getItem: (key: string) => legacy.get(key) ?? null,
    removeItem: (key: string) => { legacy.delete(key) },
  } as Storage
  return createProjectStore({ indexedDB, localStorage: () => localStorage })
}

function project(changes: Partial<Project> = {}): Project {
  return { imageSrc: 'photo', originalImageSrc: 'photo', editState: INITIAL_EDIT_STATE, ...changes }
}

function storedKeys(put: { mock: { calls: unknown[][] } }): unknown[] {
  return put.mock.calls.map((call) => call[1])
}

const failing = (): IDBFactory => { throw new Error('storage is off') }

beforeEach(() => {
  factory = new IDBFactory()
  legacy = new Map()
  vi.restoreAllMocks()
})

describe('project store', () => {
  it('has nothing to restore at first', async () => {
    expect(await newStore().load()).toBeNull()
  })

  it('restores the photos and edits, without tool state', async () => {
    const mask = new Uint8Array([1, 2, 3, 4]).buffer
    const editState = {
      ...INITIAL_EDIT_STATE,
      brightness: 1.3,
      retouch: [{ type: 'selection' as const, op: 'erase' as const, mask, width: 2, height: 2 }],
      selectionMask: mask,
      selectionSize: { w: 2, h: 2 },
      drawingMode: 'wand' as const,
      healSource: { x: 0.1, y: 0.2 },
    }
    await newStore().save(project({ imageSrc: 'edited', originalImageSrc: 'original', editState }))
    expect(await newStore().load()).toMatchObject({
      imageSrc: 'edited',
      originalImageSrc: 'original',
      editState: { ...editState, selectionMask: null, selectionSize: null, drawingMode: null, healSource: null },
    })
  })

  it('writes the photo only when it changes', async () => {
    const store = newStore()
    await store.save(project())
    const put = vi.spyOn(IDBObjectStore.prototype, 'put')
    await store.save(project({ editState: { ...INITIAL_EDIT_STATE, contrast: 2 } }))
    expect(storedKeys(put)).toEqual(['edits'])
    put.mockClear()
    await store.save(project({ imageSrc: 'upscaled' }))
    expect(storedKeys(put)).toEqual(['edits', 'photo', 'token'])
  })

  it('never mixes the photo of one tab with the edits of another', async () => {
    const [a, b] = [newStore(), newStore()]
    await a.save(project({ imageSrc: 'a', originalImageSrc: 'a' }))
    await b.save(project({ imageSrc: 'b', originalImageSrc: 'b' }))
    await a.save(project({ imageSrc: 'a', originalImageSrc: 'a', editState: { ...INITIAL_EDIT_STATE, contrast: 2 } }))
    expect(await newStore().load()).toMatchObject({ imageSrc: 'a', originalImageSrc: 'a', editState: { contrast: 2 } })
  })

  it('restores edits saved while leaving, unless another tab took over', async () => {
    const [a, b] = [newStore(), newStore()]
    const photoA = project({ imageSrc: 'a', originalImageSrc: 'a' })
    await a.save(photoA)
    await a.saveBeforeLeaving({ ...photoA, editState: { ...INITIAL_EDIT_STATE, contrast: 2 } })
    expect(await newStore().load()).toMatchObject({ imageSrc: 'a', editState: { contrast: 2 } })
    await b.save(project({ imageSrc: 'b', originalImageSrc: 'b', editState: { ...INITIAL_EDIT_STATE, contrast: 3 } }))
    await a.saveBeforeLeaving({ ...photoA, editState: { ...INITIAL_EDIT_STATE, contrast: 4 } })
    expect(await newStore().load()).toMatchObject({ imageSrc: 'b', editState: { contrast: 3 } })
  })

  it('stays cleared when a save was still running', async () => {
    const store = newStore()
    const saving = store.save(project())
    await store.clear()
    await saving
    expect(await store.load()).toBeNull()
  })

  it('reports failures and works again afterwards', async () => {
    let off = true
    const store = newStore(() => (off ? failing() : factory))
    await expect(store.save(project())).rejects.toThrow('storage is off')
    off = false
    await store.save(project())
    expect(await store.load()).not.toBeNull()
  })

  it('reconnects after another tab deleted the database', async () => {
    const store = newStore()
    await store.save(project())
    await new Promise<void>((resolve, reject) => {
      const request = factory.deleteDatabase('photosai')
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    await store.save(project())
    expect(await newStore().load()).toMatchObject({ imageSrc: 'photo', originalImageSrc: 'photo' })
  })
})

describe('old localStorage saves', () => {
  const old = JSON.stringify({
    imageSrc: 'old-photo',
    savedAt: 5,
    editState: { brightness: 1.4, selectionMask: { 0: 1 }, selectionSize: { w: 1, h: 1 }, lut: { size: 1, data: { 0: 0.5, 1: 1, 2: 0 } } },
  })

  it('move over once', async () => {
    legacy.set(LEGACY_KEY, old)
    const loaded = await newStore().load()
    expect(loaded).toMatchObject({ imageSrc: 'old-photo', originalImageSrc: 'old-photo', editState: { brightness: 1.4, contrast: 1, selectionMask: null, selectionSize: null } })
    expect(loaded?.editState.lut).toEqual({ size: 1, data: new Float32Array([0.5, 1, 0]) })
    expect(legacy.has(LEGACY_KEY)).toBe(false)
    expect(await newStore().load()).toMatchObject({ imageSrc: 'old-photo', editState: { brightness: 1.4 } })
  })

  it('are kept, and still open, when they cannot be moved', async () => {
    legacy.set(LEGACY_KEY, old)
    expect(await newStore(failing).load()).toMatchObject({ imageSrc: 'old-photo' })
    expect(legacy.has(LEGACY_KEY)).toBe(true)
  })

  it('do not replace newer work', async () => {
    await newStore().save(project())
    legacy.set(LEGACY_KEY, old)
    expect(await newStore().load()).toMatchObject({ imageSrc: 'photo' })
  })
})
