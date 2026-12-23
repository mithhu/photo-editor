import { useId } from 'react'
import { NumberField } from '../NumberField'
import { actionClass, optionClass, patchGroup } from './panelUtils'
import { computeLayout } from '../../render/layout'
import type { PanelProps } from './types'
import type { ImageDims } from './usePanelState'

const MAX_SIDE = 10000

interface ResizePanelProps extends PanelProps {
  imageDims: ImageDims | null
}

export function ResizePanel({ editState, applyChange, applyNestedSliderChange, imageDims, compact }: ResizePanelProps) {
  const { width, height, lockAspect } = editState.resize
  const id = useId()
  // The shape being exported, after crop and rotation
  const shape = imageDims && computeLayout(imageDims, editState, { w: 1e6, h: 1e6 })
  const gap = compact ? '' : 'mb-3'

  /** 0 means the photo's own size */
  const setSide = (side: 'width' | 'height', value: number): void => {
    if (value === 0 && lockAspect) {
      patchGroup(applyNestedSliderChange, 'resize', { width: 0, height: 0 })
    } else if (!lockAspect || !shape) {
      patchGroup(applyNestedSliderChange, 'resize', { [side]: value })
    } else if (side === 'width') {
      patchGroup(applyNestedSliderChange, 'resize', { width: value, height: Math.max(1, Math.round(value * (shape.height / shape.width))) })
    } else {
      patchGroup(applyNestedSliderChange, 'resize', { height: value, width: Math.max(1, Math.round(value * (shape.width / shape.height))) })
    }
  }

  return (
    <div className={compact ? 'space-y-3' : ''}>
      {imageDims && (
        <p className={`text-xs text-zinc-500 ${gap}`}>
          Original: {imageDims.w} × {imageDims.h}px
        </p>
      )}
      <div className={`grid grid-cols-2 gap-3 ${gap}`}>
        {(['width', 'height'] as const).map((side) => (
          <div key={side}>
            <label htmlFor={`${id}-${side}`} className="text-xs text-zinc-500 mb-1 block">{side === 'width' ? 'Width' : 'Height'}</label>
            <NumberField
              id={`${id}-${side}`}
              min={1}
              max={MAX_SIDE}
              value={editState.resize[side] || null}
              placeholder={String(Math.round((side === 'width' ? shape?.width : shape?.height) ?? 0))}
              onChange={(value) => setSide(side, value)}
              onClear={() => setSide(side, 0)}
              className="w-full bg-zinc-800 px-2 py-1.5 rounded text-sm text-zinc-200"
            />
          </div>
        ))}
      </div>
      <div className={`flex items-center gap-3 ${gap}`}>
        <button
          onClick={() => patchGroup(applyChange, 'resize', { lockAspect: !lockAspect })}
          aria-label={`${lockAspect ? 'Locked' : 'Unlocked'} aspect ratio`}
          aria-pressed={lockAspect}
          className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${optionClass(lockAspect, compact)}`}
        >
          {lockAspect ? '🔒 Locked' : '🔓 Unlocked'}
        </button>
        <span className={`text-zinc-500 ${compact ? 'text-[10px]' : 'text-xs'}`}>Aspect ratio</span>
      </div>
      {(width > 0 || height > 0) && (
        <button
          onClick={() => applyChange({ resize: { width: 0, height: 0, lockAspect: true } })}
          className={`w-full ${actionClass(compact)}`}
        >
          Reset to Original
        </button>
      )}
    </div>
  )
}
