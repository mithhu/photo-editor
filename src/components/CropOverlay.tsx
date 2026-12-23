import React, { useState, useCallback, useEffect, useRef } from 'react'
import { moveCrop, resizeCrop } from '../utils/cropFrame'

/** Reach of a handle; the visible square is smaller */
const HANDLE_SIZE = 28

interface HandleConfig {
  id: string
  row: number
  col: number
  cursor: string
}

const HANDLES: HandleConfig[] = [
  { id: 'nw', row: 0, col: 0, cursor: 'nwse-resize' },
  { id: 'ne', row: 0, col: 1, cursor: 'nesw-resize' },
  { id: 'sw', row: 1, col: 0, cursor: 'nesw-resize' },
  { id: 'se', row: 1, col: 1, cursor: 'nwse-resize' },
  { id: 'n', row: 0, col: 0.5, cursor: 'ns-resize' },
  { id: 's', row: 1, col: 0.5, cursor: 'ns-resize' },
  { id: 'w', row: 0.5, col: 0, cursor: 'ew-resize' },
  { id: 'e', row: 0.5, col: 1, cursor: 'ew-resize' },
]

interface CropRegion {
  x: number
  y: number
  w: number
  h: number
}

interface DragState {
  pointerId: number
  type: 'move' | 'resize'
  handle: string | null
  startX: number
  startY: number
  overlayW: number
  overlayH: number
  initialRegion: CropRegion
}

function getAspectRatio(cropRatio: string): number | null {
  const ratios: Record<string, number> = {
    '1:1': 1,
    '4:5': 4 / 5,
    '16:9': 16 / 9,
    '9:16': 9 / 16,
    '3:4': 3 / 4,
    '2:3': 2 / 3,
  }
  return ratios[cropRatio] ?? null
}

interface CropOverlayProps {
  cropRegion: CropRegion
  onCropChange: (region: CropRegion) => void
  isActive: boolean
  cropRatio: string
  /** Corners of what is kept, when straightening trims the frame */
  keptArea?: { x: number; y: number }[] | null
}

export function CropOverlay({ cropRegion, onCropChange, isActive, cropRatio, keptArea }: CropOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [isDragging, setIsDragging] = useState<boolean>(false)
  const [dragType, setDragType] = useState<'move' | 'resize' | null>(null)

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, handleId: string | null) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const overlay = overlayRef.current
    if (!overlay) return
    const rect = overlay.getBoundingClientRect()

    const type: 'move' | 'resize' = handleId ? 'resize' : 'move'
    dragRef.current = {
      pointerId: e.pointerId,
      type,
      handle: handleId,
      startX: e.clientX,
      startY: e.clientY,
      overlayW: rect.width,
      overlayH: rect.height,
      initialRegion: { ...cropRegion },
    }
    setIsDragging(true)
    setDragType(type)
  }, [cropRegion])

  const handlePointerMove = useCallback((e: PointerEvent) => {
    const drag = dragRef.current
    if (!drag || e.pointerId !== drag.pointerId) return

    const dx = (e.clientX - drag.startX) / drag.overlayW
    const dy = (e.clientY - drag.startY) / drag.overlayH
    if (drag.type === 'move') {
      onCropChange(moveCrop(drag.initialRegion, dx, dy))
      return
    }
    const { w, h } = drag.initialRegion
    const ratio = getAspectRatio(cropRatio)
    let shape: number | null = null
    if (ratio) {
      // A photo turned after cropping has its frame on its side
      const current = (w * drag.overlayW) / (h * drag.overlayH)
      const upright = Math.abs(Math.log(current / ratio)) <= Math.abs(Math.log(current * ratio))
      shape = ((upright ? ratio : 1 / ratio) * drag.overlayH) / drag.overlayW
    }
    onCropChange(resizeCrop(drag.initialRegion, drag.handle!, dx, dy, shape))
  }, [cropRatio, onCropChange])

  const handlePointerUp = useCallback(() => {
    if (dragRef.current) {
      dragRef.current = null
      setIsDragging(false)
      setDragType(null)
    }
  }, [])

  useEffect(() => {
    if (!isDragging) return
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    // A second finger zooms instead
    window.addEventListener('pointerdown', handlePointerUp, true)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      window.removeEventListener('pointerdown', handlePointerUp, true)
    }
  }, [isDragging, handlePointerMove, handlePointerUp])

  if (!isActive || !cropRegion) return null

  const { x, y, w, h } = cropRegion
  const pct = (v: number): string => `${v * 100}%`

  return (
    <div ref={overlayRef} className="absolute inset-0 z-10">
      <div className="absolute bg-black/50" style={{ top: 0, left: 0, right: 0, height: pct(y) }} />
      <div className="absolute bg-black/50" style={{ top: pct(y + h), left: 0, right: 0, bottom: 0 }} />
      <div className="absolute bg-black/50" style={{ top: pct(y), left: 0, width: pct(x), height: pct(h) }} />
      <div className="absolute bg-black/50" style={{ top: pct(y), left: pct(x + w), right: 0, height: pct(h) }} />

      <div
        className="absolute border border-white/70"
        style={{
          top: pct(y),
          left: pct(x),
          width: pct(w),
          height: pct(h),
          cursor: dragType === 'move' ? 'grabbing' : 'grab',
        }}
        onPointerDown={(e) => handlePointerDown(e, null)}
      >
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/20" />
          <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/20" />
          <div className="absolute top-1/3 left-0 right-0 h-px bg-white/20" />
          <div className="absolute top-2/3 left-0 right-0 h-px bg-white/20" />
        </div>
      </div>

      {keptArea && (
        <svg role="img" aria-label="Dashed line: what is kept after straightening" className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none">
          <polygon points={keptArea.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="white" strokeWidth={1.5} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
      )}

      {HANDLES.map(({ id, row, col, cursor }) => {
        const hx = x + w * col
        const hy = y + h * row
        return (
          <div
            key={id}
            className="absolute z-20 flex items-center justify-center after:absolute pointer-coarse:after:-inset-3"
            style={{
              left: `calc(${pct(hx)} - ${HANDLE_SIZE / 2}px)`,
              top: `calc(${pct(hy)} - ${HANDLE_SIZE / 2}px)`,
              width: HANDLE_SIZE,
              height: HANDLE_SIZE,
              cursor,
            }}
            onPointerDown={(e) => handlePointerDown(e, id)}
          >
            <div className="w-2.5 h-2.5 bg-white border border-zinc-800" />
          </div>
        )
      })}
    </div>
  )
}
