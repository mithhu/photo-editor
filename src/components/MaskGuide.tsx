import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { ApplyOptions } from '../hooks/useEditHistory'
import type { Point } from '../render/layout'
import { maskKey, useActiveMask } from '../state/maskGuide'
import type { EditState } from '../types'
import { maskHandles, moveMaskHandle, type MaskHandle } from '../utils/maskHandles'
import type { Mask } from './MaskPanel'

interface MaskGuideProps {
  masks: EditState['masks']
  zoom: number
  onApplyChange: ((updater: (s: EditState) => EditState, options?: ApplyOptions) => void) | null
}

const STEP = 0.01
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -STEP, y: 0 }, ArrowRight: { x: STEP, y: 0 }, ArrowUp: { x: 0, y: -STEP }, ArrowDown: { x: 0, y: STEP },
}

/** Outline of the mask being edited, over the preview rather than in it, so it can't end up in a file. */
export function MaskGuide({ masks, zoom, onApplyChange }: MaskGuideProps) {
  const active = useActiveMask()
  const layerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ handle: MaskHandle['id']; grip: Point } | null>(null)
  const gestureRef = useRef<number>(0)
  const all = (masks ?? []) as Mask[]
  const index = active === null ? -1 : all.findIndex((m, i) => maskKey(m, i) === active)
  if (index < 0 || active === null) return null
  const mask = all[index]

  const move = (handle: MaskHandle['id'], to: Point): void => {
    onApplyChange?.((s) => ({
      ...s,
      masks: s.masks.map((m, i) => (i === index ? { ...(m as Mask), ...moveMaskHandle(m as Mask, handle, to) } : m)),
    }), { coalesce: `mask-${gestureRef.current}` })
  }
  const pointOf = (e: PointerEvent): Point => {
    const box = layerRef.current!.getBoundingClientRect()
    return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }
  }
  const handleDown = (e: PointerEvent<HTMLButtonElement>, { id, at }: MaskHandle): void => {
    const p = pointOf(e)
    gestureRef.current++
    dragRef.current = { handle: id, grip: { x: at.x - p.x, y: at.y - p.y } }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const handleMove = (e: PointerEvent<HTMLButtonElement>): void => {
    const drag = dragRef.current
    if (!drag) return
    const p = pointOf(e)
    move(drag.handle, { x: p.x + drag.grip.x, y: p.y + drag.grip.y })
  }
  const handleKey = (e: KeyboardEvent, { id, at }: MaskHandle): void => {
    const by = ARROWS[e.key]
    if (!by) return
    e.preventDefault()
    if (!e.repeat) gestureRef.current++
    move(id, { x: at.x + by.x, y: at.y + by.y })
  }
  const endDrag = (): void => { dragRef.current = null }

  const line = (dashed: boolean) => ({
    fill: 'none', vectorEffect: 'non-scaling-stroke' as const, strokeDasharray: dashed ? `${6 / zoom} ${4 / zoom}` : undefined,
  })
  /** Everything along such a line gets the same share of the effect */
  const across = (x: number, y: number) => {
    const dx = mask.endX - mask.startX, dy = mask.endY - mask.startY
    const reach = 3 / (Math.hypot(dx, dy) || 1)
    return { x1: x - dy * reach, y1: y + dx * reach, x2: x + dy * reach, y2: y - dx * reach }
  }
  const shapes = (
    <>
      {mask.type === 'radial' ? (
        <>
          <ellipse cx={mask.centerX} cy={mask.centerY} rx={mask.radiusX} ry={mask.radiusY} {...line(false)} />
          {mask.feather > 0 && mask.feather < 1 && (
            <ellipse cx={mask.centerX} cy={mask.centerY} rx={mask.radiusX * (1 - mask.feather)} ry={mask.radiusY * (1 - mask.feather)} {...line(true)} />
          )}
        </>
      ) : (
        <>
          <line {...across(mask.startX, mask.startY)} {...line(true)} />
          <line {...across(mask.endX, mask.endY)} {...line(false)} />
          <line x1={mask.startX} y1={mask.startY} x2={mask.endX} y2={mask.endY} {...line(false)} />
        </>
      )}
    </>
  )

  return (
    <div ref={layerRef} className="absolute inset-0 z-10 pointer-events-none">
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 w-full h-full overflow-hidden rounded-lg">
        <g stroke="black" strokeOpacity={0.6} strokeWidth={3 / zoom}>{shapes}</g>
        <g stroke="white" strokeWidth={1.5 / zoom}>{shapes}</g>
      </svg>
      {maskHandles(mask).map((handle) => (
        <button
          key={handle.id}
          type="button"
          data-mask-key={active}
          aria-label={`${handle.label}. Drag it or use the arrow keys.`}
          title={handle.label}
          onPointerDown={(e) => handleDown(e, handle)}
          onPointerMove={handleMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={(e) => handleKey(e, handle)}
          className="absolute w-11 h-11 -m-5.5 flex items-center justify-center rounded-full pointer-events-auto cursor-move touch-none"
          style={{ left: `${handle.at.x * 100}%`, top: `${handle.at.y * 100}%`, transform: `scale(${1 / zoom})` }}
        >
          <span className={`block rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)] ${
            handle.id === 'centre' ? 'w-4 h-4 bg-indigo-500' : handle.id === 'end' ? 'w-3 h-3 bg-white' : 'w-3 h-3 bg-black/50'
          }`} />
        </button>
      ))}
    </div>
  )
}
