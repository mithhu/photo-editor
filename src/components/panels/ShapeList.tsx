import type { ChangeEvent } from 'react'
import type { ShapeOverlay } from '../../types'
import type { PanelProps } from './types'

/** Size, colour and delete controls for each shape or sticker on the photo */
export function ShapeList({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  const shapes = editState.shapeOverlays || []
  if (shapes.length === 0) return null

  const updateShape = (index: number, patch: Partial<ShapeOverlay>) =>
    applyNestedSliderChange((s) => ({ ...s, shapeOverlays: s.shapeOverlays.map((o, j) => (j === index ? { ...o, ...patch } : o)) }))
  const removeShape = (index: number) =>
    applyChange((s) => ({ ...s, shapeOverlays: s.shapeOverlays.filter((_, j) => j !== index) }))

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3 max-h-64 overflow-y-auto mt-4'}>
      {shapes.map((shape, i) => (
        <div key={shape.id ?? i} role="group" aria-label={`${shape.type === 'sticker' ? `${shape.emoji || ''} sticker` : shape.type?.replace('-', ' ')} ${i + 1}`} className="bg-zinc-800/50 rounded-lg p-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-400 capitalize flex items-center gap-1">
              {shape.type === 'sticker' ? `${shape.emoji || ''} Sticker` : shape.type?.replace('-', ' ')}
            </span>
            <button onClick={() => removeShape(i)} aria-label="Delete" className="px-2 pointer-coarse:px-4 text-red-400 hover:text-red-300 text-sm">
              ×
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-zinc-500 w-8">Size</span>
            <input
              type="range"
              aria-label="Size"
              min={10}
              max={300}
              value={shape.size ?? 40}
              onChange={(e: ChangeEvent<HTMLInputElement>) => updateShape(i, { size: Number(e.target.value) })}
              className="flex-1 accent-indigo-500"
            />
            <span className="text-[10px] text-zinc-400 w-8 text-right">{shape.size ?? 40}</span>
          </div>
          {shape.type !== 'sticker' && (
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-zinc-500 w-8">Color</span>
              <input
                type="color"
                aria-label="Color"
                value={shape.color ?? '#ffffff'}
                onChange={(e: ChangeEvent<HTMLInputElement>) => updateShape(i, { color: e.target.value })}
                className="w-7 h-7 rounded cursor-pointer"
              />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
