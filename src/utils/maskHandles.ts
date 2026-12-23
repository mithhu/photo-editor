import type { Mask } from '../components/MaskPanel'
import type { Point } from '../render/layout'

/** Points of a mask that can be dragged on the photo. All positions are fractions of the picture. */
export interface MaskHandle {
  id: 'centre' | 'start' | 'end'
  label: string
  at: Point
}

const clamp = (v: number): number => Math.min(1, Math.max(0, v))

export function maskHandles(mask: Mask): MaskHandle[] {
  if (mask.type === 'radial') return [{ id: 'centre', label: 'Centre of the mask', at: { x: mask.centerX, y: mask.centerY } }]
  const start = { x: mask.startX, y: mask.startY }, end = { x: mask.endX, y: mask.endY }
  return [
    { id: 'centre', label: 'Middle of the mask', at: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } },
    { id: 'start', label: 'Start of the mask, where it has no effect', at: start },
    { id: 'end', label: 'End of the mask, where it has its full effect', at: end },
  ]
}

/** What changes in the mask when a handle is moved to `to`. Nothing leaves the picture. */
export function moveMaskHandle(mask: Mask, handle: MaskHandle['id'], to: Point): Partial<Mask> {
  const x = clamp(to.x), y = clamp(to.y)
  if (mask.type === 'radial') return { centerX: x, centerY: y }
  if (handle === 'start') return { startX: x, startY: y }
  if (handle === 'end') return { endX: x, endY: y }
  // The whole line moves, but keeps its length and direction at the edges of the picture
  const shift = (from: number, start: number, end: number): number =>
    Math.min(1 - Math.max(start, end), Math.max(-Math.min(start, end), from - (start + end) / 2))
  const dx = shift(x, mask.startX, mask.endX), dy = shift(y, mask.startY, mask.endY)
  return { startX: mask.startX + dx, startY: mask.startY + dy, endX: mask.endX + dx, endY: mask.endY + dy }
}
