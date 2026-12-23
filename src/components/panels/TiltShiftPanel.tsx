import { Slider } from '../Slider'
import { PanelSection } from './PanelSection'
import { optionClass, patchGroup } from './panelUtils'
import type { PanelProps } from './types'

const MODES = [
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
]

export function TiltShiftPanel({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  const { mode, blur, position, size } = editState.tiltShift

  return (
    <PanelSection title="Focus / Tilt-Shift" compact={compact}>
      <div role="group" aria-label="Focus shape" className={`flex gap-2 ${compact ? 'mb-2' : 'mb-3'}`}>
        {MODES.map((m) => (
          <button
            key={m.id}
            onClick={() => patchGroup(applyChange, 'tiltShift', { mode: m.id })}
            aria-pressed={mode === m.id}
            className={`flex-1 py-1.5 text-xs rounded-lg transition-colors ${optionClass(mode === m.id, compact)}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className={compact ? 'space-y-3' : 'space-y-4'}>
        <Slider label="Blur" value={blur} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'tiltShift', { blur: v })} min={0} max={20} step={0.5} defaultValue={0} />
        <Slider label="Position" value={position} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'tiltShift', { position: v })} min={0} max={100} step={1} defaultValue={50} />
        <Slider label="Size" value={size} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'tiltShift', { size: v })} min={0} max={100} step={1} defaultValue={30} />
      </div>
    </PanelSection>
  )
}
