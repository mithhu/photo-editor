import type { BrushStroke } from '../types'

/**
 * The strokes an eraser can still take something away from, erasers included,
 * and the ones drawn after the last eraser. Erasers with nothing drawn before
 * them are left out: they have nothing to erase.
 */
export function splitAtLastEraser(strokes: BrushStroke[]): { erased: BrushStroke[]; rest: BrushStroke[] } {
  const first = strokes.findIndex((stroke) => stroke.tool !== 'eraser')
  if (first < 0) return { erased: [], rest: [] }
  const last = strokes.map((stroke) => stroke.tool).lastIndexOf('eraser')
  return last > first
    ? { erased: strokes.slice(first, last + 1), rest: strokes.slice(last + 1) }
    : { erased: [], rest: strokes.slice(first) }
}
