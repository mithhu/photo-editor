import { Slider } from '../Slider'
import { PanelSection } from './PanelSection'
import { patchGroup } from './panelUtils'
import type { PanelProps } from './types'

export function GrainPanel({ editState, applyNestedSliderChange, compact }: PanelProps) {
  return (
    <PanelSection title="Film Grain" compact={compact}>
      <div className={compact ? 'space-y-3' : 'space-y-4'}>
        <Slider label="Amount" value={editState.grain.amount} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'grain', { amount: v })} min={0} max={100} step={1} defaultValue={0} />
        <Slider label="Size" value={editState.grain.size} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'grain', { size: v })} min={1} max={3} step={1} defaultValue={1} />
      </div>
    </PanelSection>
  )
}
