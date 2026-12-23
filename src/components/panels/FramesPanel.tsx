import type { ChangeEvent } from 'react'
import { FRAME_PRESETS } from '../../constants'
import { Slider } from '../Slider'
import { OptionButton } from './OptionButton'
import { patchGroup, PILL_ROW } from './panelUtils'
import type { PanelProps } from './types'

export function FramesPanel({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  const { type, color, width } = editState.frame

  return (
    <div className={compact ? 'space-y-3' : ''}>
      <div role="group" aria-label="Frame" className={compact ? PILL_ROW : 'grid grid-cols-4 gap-2 mb-4'}>
        {FRAME_PRESETS.map((fp) => (
          <OptionButton
            key={fp.id}
            active={type === fp.id}
            compact={compact}
            className="py-2 px-1 text-[11px] rounded-lg text-center"
            onClick={() => patchGroup(applyChange, 'frame', { type: fp.id, width: fp.id === 'none' ? 0 : Math.max(width || 0, 10) })}
          >
            {fp.name}
          </OptionButton>
        ))}
      </div>
      {type && type !== 'none' && (
        <div className={compact ? 'space-y-3' : 'space-y-4'}>
          <div className="flex items-center gap-3">
            <span className={`text-zinc-400 ${compact ? 'text-xs' : 'text-sm'}`}>Color</span>
            <input
              type="color"
              aria-label="Frame color"
              value={color || '#ffffff'}
              onChange={(e: ChangeEvent<HTMLInputElement>) => patchGroup(applyNestedSliderChange, 'frame', { color: e.target.value })}
              className="w-8 h-8 rounded cursor-pointer border border-zinc-700"
            />
            {!compact && <span className="text-xs text-zinc-500">{color || '#ffffff'}</span>}
          </div>
          <Slider label="Width" value={width} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'frame', { width: v })} min={0} max={50} step={1} defaultValue={10} unit="px" />
        </div>
      )}
    </div>
  )
}
