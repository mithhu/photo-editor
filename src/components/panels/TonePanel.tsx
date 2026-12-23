import { Slider } from '../Slider'
import { SuggestionChips } from '../SuggestionChips'
import { LIGHT_SLIDERS, DETAIL_SLIDERS, WHITE_BALANCE_PRESETS } from './config'
import type { PanelProps } from './types'
import type { PanelState } from './usePanelState'

interface TonePanelProps extends PanelProps {
  exposure: PanelState['exposure']
}

/** Exposure suggestions, tone sliders and white balance presets */
export function TonePanel({ editState, applyChange, applySliderChange, exposure, compact }: TonePanelProps) {
  const renderSliders = (sliders: typeof LIGHT_SLIDERS) =>
    sliders.map(({ key, ...slider }) => (
      <Slider key={key} {...slider} value={editState[key]} onChange={(v: number) => applySliderChange(key, v)} />
    ))

  const Heading = compact ? 'h3' : 'h4'

  return (
    <>
      <div className={compact ? 'pb-2 border-b border-zinc-800/50' : 'mb-4 pb-3 border-b border-zinc-700/50'}>
        <Heading className={`text-[10px] font-medium text-zinc-500 uppercase tracking-wide ${compact ? 'mb-1.5' : 'mb-2'}`}>Suggestions</Heading>
        <SuggestionChips
          suggestions={exposure.suggestions}
          loading={exposure.loading}
          onAnalyze={exposure.analyze}
          onApply={applyChange}
        />
      </div>
      <div className={compact ? 'space-y-3' : 'space-y-4'}>
        {renderSliders(LIGHT_SLIDERS)}
        <div className={`flex flex-wrap gap-1 ${compact ? 'mt-1' : 'mt-2'}`}>
          {WHITE_BALANCE_PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => applyChange({ warmth: p.warmth, tint: p.tint })}
              className={`bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded transition-colors ${
                compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1 text-[10px]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {renderSliders(DETAIL_SLIDERS)}
      </div>
    </>
  )
}
