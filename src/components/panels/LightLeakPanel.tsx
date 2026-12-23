import { LIGHT_LEAK_PRESETS } from '../../constants'
import { Slider } from '../Slider'
import { OptionButton } from './OptionButton'
import { PanelSection } from './PanelSection'
import { patchGroup, PILL_ROW } from './panelUtils'
import type { PanelProps } from './types'

export function LightLeakPanel({ editState, applyChange, applyNestedSliderChange, compact }: PanelProps) {
  const { type, intensity } = editState.lightLeak

  return (
    <PanelSection title="Light Leaks" compact={compact}>
      <div role="group" aria-label="Light leak" className={compact ? PILL_ROW : 'flex flex-wrap gap-2 mb-3'}>
        {LIGHT_LEAK_PRESETS.map((ll) => (
          <OptionButton
            key={ll.id}
            active={type === ll.id}
            compact={compact}
            className="py-1.5 px-3 text-xs rounded-lg"
            onClick={() => patchGroup(applyChange, 'lightLeak', { type: ll.id, intensity: ll.id === 'none' ? 0 : intensity || 0.5 })}
          >
            {ll.name}
          </OptionButton>
        ))}
      </div>
      {type && type !== 'none' && (
        <div className={compact ? 'mt-2' : ''}>
          <Slider label="Intensity" value={intensity} onChange={(v: number) => patchGroup(applyNestedSliderChange, 'lightLeak', { intensity: v })} min={0} max={1} step={0.05} defaultValue={0.5} />
        </div>
      )}
    </PanelSection>
  )
}
