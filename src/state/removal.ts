/** Rules for when the result of a removal, which takes a while, may still be used. */
import type { EditState, RemoveOp } from '../types'

export interface RemovalContext {
  imageSrc: string
  retouch: EditState['retouch']
  drawingMode: EditState['drawingMode']
  /** Undo steps behind the current state */
  historyIndex: number
}

/** True when the photo or its retouching changed, the user undid something, or left the tool. */
export function isRemovalStale(before: RemovalContext, now: RemovalContext): boolean {
  return before.imageSrc !== now.imageSrc
    || before.retouch !== now.retouch
    || before.drawingMode !== now.drawingMode
    || now.historyIndex < before.historyIndex
}

/** Add the result as one edit, unless the retouching it was based on is gone. */
export function addRemoval(state: EditState, op: RemoveOp, basedOn: EditState['retouch'], clearSelection: boolean): EditState {
  if (state.retouch !== basedOn) return state
  return {
    ...state,
    retouch: [...(state.retouch ?? []), op],
    ...(clearSelection ? { selectionMask: null, selectionSize: null } : {}),
  }
}
