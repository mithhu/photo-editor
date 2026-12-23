/** Heal and Remove have their own size, as they need a much bigger one than drawing does. */
import type { EditState } from '../types'

type SizeKey = 'brushSize' | 'retouchSize'

export const BRUSH_SIZES = { min: 1, max: 50, initial: 5 }
export const RETOUCH_SIZES = { min: 4, max: 100, initial: 30 }

const isRetouching = (mode: EditState['drawingMode']): boolean => mode === 'heal' || mode === 'remove'

export function toolSizes(mode: EditState['drawingMode']): { key: SizeKey; min: number; max: number; initial: number } {
  return isRetouching(mode) ? { key: 'retouchSize', ...RETOUCH_SIZES } : { key: 'brushSize', ...BRUSH_SIZES }
}

/** Diameter of the current tool in layout pixels */
export function toolSize(edits: Pick<EditState, 'drawingMode' | 'brushSize' | 'retouchSize'>): number {
  const { key, initial } = toolSizes(edits.drawingMode)
  return edits[key] ?? initial
}

/** A size for Heal and Remove that covers a blemish or a small object, for a photo shown at this size */
export function suggestRetouchSize({ width, height }: { width: number; height: number }): number {
  return Math.round(Math.min(60, Math.max(12, Math.min(width, height) * 0.05)))
}

export function changeToolSize(edits: EditState, by: number): EditState {
  const { key, min, max } = toolSizes(edits.drawingMode)
  return { ...edits, [key]: Math.max(min, Math.min(max, toolSize(edits) + by)) }
}
