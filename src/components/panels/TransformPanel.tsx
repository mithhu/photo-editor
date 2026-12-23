import { Slider } from '../Slider'
import { PERSPECTIVE_SLIDERS } from './config'
import { actionClass, patchGroup } from './panelUtils'
import type { PanelProps } from './types'

export function TransformPanel({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {PERSPECTIVE_SLIDERS.map(({ key, label, limit, step }) => (
        <Slider
          key={key}
          label={label}
          value={editState.perspective[key]}
          onChange={(v: number) => patchGroup(applyNestedSliderChange, 'perspective', { [key]: v })}
          min={-limit}
          max={limit}
          step={step}
          defaultValue={0}
          unit="deg"
        />
      ))}
      <button
        onClick={() => applyChange({ perspective: { horizontal: 0, vertical: 0, rotation: 0 } })}
        className={`w-full ${actionClass(compact)}`}
      >
        Reset Transform
      </button>
    </div>
  )
}
