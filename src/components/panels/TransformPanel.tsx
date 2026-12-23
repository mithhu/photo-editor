import { Slider } from '../Slider'
import { PERSPECTIVE_SLIDERS } from './config'
import { actionClass, patchGroup } from './panelUtils'
import type { PanelProps } from './types'

export function TransformPanel({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  const { perspective } = editState
  const isTilted = perspective.horizontal !== 0 || perspective.vertical !== 0 || perspective.rotation !== 0

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {PERSPECTIVE_SLIDERS.map(({ key, label, limit, step }) => (
        <Slider
          key={key}
          label={label}
          value={perspective[key]}
          onChange={(v: number) => patchGroup(applyNestedSliderChange, 'perspective', {
            [key]: v,
            // Older projects never had a choice: keep a tilt they already have as it was, but fill new ones
            ...(perspective.fill === undefined && !isTilted ? { fill: true } : {}),
          })}
          min={-limit}
          max={limit}
          step={step}
          defaultValue={0}
          unit="deg"
        />
      ))}
      {isTilted && (
        <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={!!perspective.fill}
            onChange={(e) => patchGroup(applyChange, 'perspective', { fill: e.target.checked })}
            className="accent-indigo-500 w-4 h-4 rounded"
          />
          Fill the frame (no empty corners)
        </label>
      )}
      <button
        onClick={() => applyChange({ perspective: { horizontal: 0, vertical: 0, rotation: 0, fill: true } })}
        className={`w-full ${actionClass(compact)}`}
      >
        Reset Transform
      </button>
    </div>
  )
}
