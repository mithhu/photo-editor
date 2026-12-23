import type { ChangeEvent } from 'react'
import { Slider } from '../Slider'
import { PanelSection } from './PanelSection'
import { optionClass, patchGroup } from './panelUtils'
import type { PanelProps } from './types'

export function SelectiveColorPanel({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  const { enabled, hue, range } = editState.selectiveColor

  return (
    <PanelSection title="Selective Color" compact={compact}>
      <div className={`flex items-center gap-2 ${compact ? 'mb-2' : 'mb-3'}`}>
        <button
          onClick={() => patchGroup(applyChange, 'selectiveColor', { enabled: !enabled })}
          aria-label="Selective color on/off"
          aria-pressed={enabled}
          className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${optionClass(enabled, compact)}`}
        >
          {enabled ? 'On' : 'Off'}
        </button>
        <span className={`text-zinc-500 ${compact ? 'text-[10px]' : 'text-xs'}`}>
          {compact ? 'Color splash' : 'Keep one color, desaturate the rest'}
        </span>
      </div>
      {enabled && (
        <div className={compact ? 'space-y-3' : 'space-y-4'}>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-zinc-400">Hue</span>
              <span className="text-xs text-zinc-500">{hue}°</span>
            </div>
            <input
              type="range"
              aria-label="Hue to keep"
              aria-valuetext={`${hue}°`}
              min={0}
              max={360}
              step={1}
              value={hue}
              onChange={(e: ChangeEvent<HTMLInputElement>) => patchGroup(applyNestedSliderChange, 'selectiveColor', { hue: Number(e.target.value) })}
              className="w-full h-2 rounded-full appearance-none cursor-pointer"
              style={{
                background: 'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
              }}
            />
          </div>
          <Slider label="Range" value={range} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'selectiveColor', { range: v })} min={5} max={90} step={1} defaultValue={30} unit="deg" />
        </div>
      )}
    </PanelSection>
  )
}
