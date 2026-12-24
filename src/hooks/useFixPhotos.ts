import { useCallback, useEffect, useRef, useState } from 'react'
import { batchFileName, encodeBatchImage } from '../render/batch'
import { FIXES, type Fix, type Fixes, type FixPlan } from '../render/fixPlan'
import { fixPhoto, planForPhoto } from '../render/fixPhoto'
import { announce } from '../utils/announce'
import { openPhoto } from '../utils/openPhoto'
import { loadPhoto } from '../utils/photoCanvas'

export interface FixResult {
  blob: Blob
  url: string
  name: string
}

export interface FixItem {
  id: number
  file: File
  status: 'waiting' | 'done' | 'failed'
  /** Goes up when a fix is switched on or off, so a result that is no longer wanted can be told apart */
  version: number
  /** Object URL of the photo as it was, once it is open */
  original?: string
  /** Known to have no see-through parts, which saves looking for them */
  opaque?: boolean
  size?: { w: number; h: number }
  thumbnail?: string
  plan?: FixPlan
  use?: Fixes
  result?: FixResult
  /** Why it failed */
  error?: string
  /** Something to know about a photo that did work */
  note?: string
}

const THUMBNAIL = 160

function makeThumbnail(canvas: HTMLCanvasElement): string {
  const scale = THUMBNAIL / Math.min(canvas.width, canvas.height)
  const small = document.createElement('canvas')
  small.width = small.height = THUMBNAIL
  const ctx = small.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, (THUMBNAIL - canvas.width * scale) / 2, (THUMBNAIL - canvas.height * scale) / 2, canvas.width * scale, canvas.height * scale)
  return small.toDataURL('image/jpeg', 0.8)
}

let nextId = 0

const toItems = (files: File[]): FixItem[] => files.map((file) => ({ id: ++nextId, file, status: 'waiting', version: 0 }))

const release = (item: FixItem): void => {
  if (item.original) URL.revokeObjectURL(item.original)
  if (item.result) URL.revokeObjectURL(item.result.url)
}

export interface UseFixPhotos {
  items: FixItem[]
  selected: FixItem
  select: (id: number) => void
  add: (files: File[]) => void
  toggle: (item: FixItem, fix: Fix) => void
}

/** Fixes photos one after another, the one on screen first. */
export function useFixPhotos(files: File[]): UseFixPhotos {
  const [items, setItems] = useState<FixItem[]>(() => toItems(files))
  const [selectedId, setSelectedId] = useState<number>(items[0].id)
  const itemsRef = useRef<FixItem[]>(items)
  useEffect(() => { itemsRef.current = items }, [items])

  const selected = items.find((item) => item.id === selectedId) ?? items[0]
  const next = selected.status === 'waiting' ? selected : items.find((item) => item.status === 'waiting')
  const nextId = next?.id, nextVersion = next?.version

  useEffect(() => {
    if (nextId === undefined) return
    const stop = new AbortController()
    const { signal } = stop
    const update = (change: Partial<FixItem>): void =>
      setItems((all) => all.map((item) => (item.id === nextId ? { ...item, ...change } : item)))

    const run = async (): Promise<void> => {
      let item = itemsRef.current.find((it) => it.id === nextId)!
      if (!item.original) {
        const { blob, note } = await openPhoto(item.file)
        if (signal.aborted) return
        item = { ...item, original: URL.createObjectURL(blob), opaque: /jpeg|hei[cf]/.test(blob.type), note: note ?? undefined }
        update({ original: item.original, opaque: item.opaque, note: item.note })
      }
      const photo = await loadPhoto(item.original!)
      if (signal.aborted) return
      const plan = item.plan ?? planForPhoto(photo)
      const use = item.use ?? plan.needs
      update({ plan, use, size: { w: photo.naturalWidth, h: photo.naturalHeight } })
      const { canvas, limited } = await fixPhoto(photo, plan, use, signal)
      const blob = await encodeBatchImage(canvas, item.opaque ? 'jpeg' : 'auto')
      const thumbnail = makeThumbnail(canvas)
      canvas.width = canvas.height = 0
      if (signal.aborted) return
      // Its place in the list keeps names apart, whatever order the photos are done in
      const all = itemsRef.current
      const before = all.slice(0, all.findIndex((it) => it.id === nextId))
      const taken = new Set<string>()
      for (const { file } of before) batchFileName(file.name, blob.type, taken, 'fixed')
      if (item.result) URL.revokeObjectURL(item.result.url)
      update({
        status: 'done',
        thumbnail,
        result: { blob, url: URL.createObjectURL(blob), name: batchFileName(item.file.name, blob.type, taken, 'fixed') },
        note: limited ? 'Saved smaller than the original: the full size is too much for this device.' : item.note,
      })
      announce(FIXES.some((fix) => use[fix]) ? `${item.file.name} is fixed` : `${item.file.name} looks good already`)
    }

    run().catch((error: unknown) => {
      if (signal.aborted) return
      const message = error instanceof Error ? error.message : 'Something went wrong'
      update({ status: 'failed', error: message })
      announce(`${itemsRef.current.find((it) => it.id === nextId)?.file.name}: ${message}`)
    })
    return () => stop.abort()
  }, [nextId, nextVersion])

  useEffect(() => () => itemsRef.current.forEach(release), [])

  const add = useCallback((more: File[]): void => {
    const added = toItems(more)
    setItems((all) => [...all, ...added])
    setSelectedId(added[0].id)
  }, [])

  const toggle = useCallback((item: FixItem, fix: Fix): void => {
    const use = item.use ?? item.plan?.needs
    if (!use) return
    // The old result stays on screen until the new one is there
    setItems((all) => all.map((it) => (it.id === item.id
      ? { ...it, use: { ...use, [fix]: !use[fix] }, status: 'waiting', version: it.version + 1 }
      : it)))
  }, [])

  return { items, selected, select: setSelectedId, add, toggle }
}
