import { Slider } from '../Slider'
import { EFFECT_SLIDERS } from './config'
import { PanelCard } from './PanelCard'
import { PanelSection } from './PanelSection'
import type { PanelProps } from './types'

/** One-slider effects: chromatic aberration, sharpen, glitch, oil paint and so on */
export function EffectSliders({ editState, applySliderChange, compact }: PanelProps) {
  return EFFECT_SLIDERS.map(({ key, title, label, compactLabel, max, hint }) => {
    const control = (
      <>
        <Slider
          label={compact ? compactLabel ?? label : label}
          value={editState[key]}
          onChange={(v: number) => applySliderChange(key, v)}
          min={0}
          max={max}
          step={1}
        />
        {hint && <p className="text-[10px] text-zinc-500 mt-1">{hint}</p>}
      </>
    )
    return compact
      ? <PanelSection key={key} title={title} compact>{control}</PanelSection>
      : <PanelCard key={key} title={title} titleGap="mb-3" className="mt-6">{control}</PanelCard>
  })
}
