import type { EditState, RetouchOp } from '../types'
import { retouchSince } from './bakedRetouch'

const HISTORY_LIMIT = 30

/** Characters of photo data the undo steps may hold; AI tools can add a full photo per step */
const PHOTO_BUDGET = 200_000_000

/** View and tool settings: changing them is not an edit, so undo/redo leaves them alone */
const VIEW_FIELDS = [
  'zoom', 'panX', 'panY', 'drawingMode', 'brushColor', 'brushSize', 'retouchSize', 'brushOpacity',
  'wandTolerance', 'pickedColor', 'healSource', 'selectionMask', 'selectionSize',
] as const satisfies readonly (keyof EditState)[]

/** A selection is drawn over the photo as currently framed, so reframing makes it meaningless */
const GEOMETRY_FIELDS = [
  'cropRatio', 'customCrop', 'rotation', 'flipH', 'flipV', 'perspective', 'resize',
] as const satisfies readonly (keyof EditState)[]

const viewFields: ReadonlySet<string> = new Set(VIEW_FIELDS)

export type EditStateUpdater = Partial<EditState> | ((state: EditState) => EditState)

export interface ApplyOptions {
  /** Consecutive changes with the same key share one undo step (one drag, one pinch) */
  coalesce?: string
}

export interface Snapshot {
  imageSrc: string | null
  editState: EditState
}

export interface EditHistory {
  /** The photo as opened, before any AI tool replaced it */
  originalImageSrc: string | null
  past: Snapshot[]
  present: Snapshot
  /** Next redo first */
  future: Snapshot[]
  /** Coalesce key of the undo step still being added to */
  group: string | null
}

function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  // Masks and LUTs are never edited in place, and are too big to compare
  if (a instanceof ArrayBuffer || b instanceof ArrayBuffer || ArrayBuffer.isView(a) || ArrayBuffer.isView(b) || Array.isArray(a) !== Array.isArray(b)) return false
  const aKeys = Object.keys(a)
  if (aKeys.length !== Object.keys(b).length) return false
  return aKeys.every((key) => key in b && isSame(a[key as keyof typeof a], b[key as keyof typeof b]))
}

/** True when anything other than view and tool settings differs */
export function hasEdits(a: EditState, b: EditState): boolean {
  if (a === b) return false
  const keys = Object.keys({ ...a, ...b }) as (keyof EditState)[]
  return keys.some((key) => !viewFields.has(key) && !isSame(a[key], b[key]))
}

function withValidSelection(next: Snapshot, previous: Snapshot): Snapshot {
  const { editState } = next
  if (!editState.selectionMask && !editState.selectionSize) return next
  const reframed = next.imageSrc !== previous.imageSrc
    || GEOMETRY_FIELDS.some((key) => !isSame(editState[key], previous.editState[key]))
  return reframed ? { ...next, editState: { ...editState, selectionMask: null, selectionSize: null } } : next
}

function withViewOf(snapshot: Snapshot, current: Snapshot): Snapshot {
  const view = Object.fromEntries(VIEW_FIELDS.map((key) => [key, current.editState[key]])) as Pick<EditState, typeof VIEW_FIELDS[number]>
  return withValidSelection({ ...snapshot, editState: { ...snapshot.editState, ...view } }, current)
}

function trimPast(past: Snapshot[]): Snapshot[] {
  const photos = new Set<string>()
  let size = 0
  let start = past.length
  while (start > 0 && past.length - start < HISTORY_LIMIT) {
    const src = past[start - 1].imageSrc
    if (src && !photos.has(src)) {
      photos.add(src)
      size += src.length
      // Always keep the latest step, however big the photo is
      if (size > PHOTO_BUDGET && start < past.length) break
    }
    start--
  }
  return past.slice(start)
}

function push(history: EditHistory, present: Snapshot, group: string | null): EditHistory {
  return { ...history, past: trimPast([...history.past, history.present]), present, future: [], group }
}

export function createHistory(editState: EditState, imageSrc: string | null = null, originalImageSrc: string | null = imageSrc): EditHistory {
  return { originalImageSrc, past: [], present: { imageSrc, editState }, future: [], group: null }
}

export function applyEdit(history: EditHistory, updater: EditStateUpdater, options: ApplyOptions = {}): EditHistory {
  const { present } = history
  const current = present.editState
  const editState = typeof updater === 'function' ? updater(current) : { ...current, ...updater }
  if (!hasEdits(current, editState)) {
    if (VIEW_FIELDS.every((key) => Object.is(current[key], editState[key]))) return history
    return { ...history, present: { ...present, editState } }
  }
  const next = withValidSelection({ ...present, editState }, present)
  const group = options.coalesce ?? null
  if (group !== null && group === history.group) return { ...history, present: next }
  return push(history, next, group)
}

/**
 * Swap in a new version of the photo that already contains the retouching in `baked`.
 * Null when some of that was undone meanwhile: the new photo would bring it back for good.
 */
export function replacePhoto(history: EditHistory, imageSrc: string, baked: readonly RetouchOp[] = []): EditHistory | null {
  const { present } = history
  if (present.imageSrc === null || present.imageSrc === imageSrc) return history
  const retouch = retouchSince(present.editState.retouch ?? [], baked)
  if (!retouch) return null
  return push(history, withValidSelection({ imageSrc, editState: { ...present.editState, retouch } }, present), null)
}

/** Back to the photo as opened, with no edits, as one undo step */
export function resetAll(history: EditHistory, initial: EditState): EditHistory {
  const { present, originalImageSrc } = history
  if (present.imageSrc === null) return history
  if (present.imageSrc === originalImageSrc) return applyEdit(history, () => initial)
  return push(history, { imageSrc: originalImageSrc, editState: initial }, null)
}

export function endGroup(history: EditHistory): EditHistory {
  return history.group === null ? history : { ...history, group: null }
}

export function undoStep(history: EditHistory): EditHistory {
  const { past, present, future } = history
  const previous = past[past.length - 1]
  if (!previous) return history
  return { ...history, past: past.slice(0, -1), present: withViewOf(previous, present), future: [present, ...future], group: null }
}

export function redoStep(history: EditHistory): EditHistory {
  const { past, present, future } = history
  const [next, ...rest] = future
  if (!next) return history
  return { ...history, past: trimPast([...past, present]), present: withViewOf(next, present), future: rest, group: null }
}
