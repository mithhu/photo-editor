import { Slider } from '../Slider'
import { DUOTONE_PRESETS } from './config'
import { patchGroup } from './panelUtils'
import type { PanelProps } from './types'

/** Mobile short form of GradientMapPanel: presets and strength, no custom colours */
export function DuotoneQuickPanel({ editState, applyChange, applyNestedSliderChange }: PanelProps) {
  const { enabled, intensity, ...colors } = editState.gradientMap

  return (
    <div className="pt-2 border-t border-zinc-800/50">
      <h3 className="text-[10px] font-medium text-zinc-500 uppercase tracking-wider mb-1.5">Duotone</h3>
      <div className="flex items-center gap-2 mb-2">
        <button
          onClick={() => patchGroup(applyChange, 'gradientMap', { enabled: !enabled })}
          aria-label="Duotone on/off"
          aria-pressed={enabled}
          className={`px-2.5 py-1 text-[10px] font-medium rounded-md transition-colors ${
            enabled ? 'bg-indigo-500 text-white' : 'bg-zinc-700 text-zinc-300'
          }`}
        >
          {enabled ? 'ON' : 'OFF'}
        </button>
      </div>
      {enabled && (
        <div className="space-y-2">
          <div role="group" aria-label="Duotone colors" className="grid grid-cols-6 gap-1">
            {DUOTONE_PRESETS.map(({ name, shadows, highlights }) => (
              <button
                key={name}
                onClick={() => patchGroup(applyChange, 'gradientMap', { shadows, highlights })}
                aria-label={name}
                aria-pressed={colors.shadows === shadows && colors.highlights === highlights}
                className="rounded overflow-hidden aria-pressed:ring-2 aria-pressed:ring-indigo-500"
                title={name}
              >
                <div className="h-5 pointer-coarse:h-10 w-full" style={{ background: `linear-gradient(90deg, ${shadows}, ${highlights})` }} />
              </button>
            ))}
          </div>
          <Slider
            label="Intensity"
            value={Math.round((intensity ?? 0.7) * 100)}
            onChange={(v: number) => patchGroup(applyNestedSliderChange, 'gradientMap', { intensity: v / 100 })}
            min={0}
            max={100}
            step={1}
            defaultValue={70}
            unit="%"
          />
        </div>
      )}
    </div>
  )
}
