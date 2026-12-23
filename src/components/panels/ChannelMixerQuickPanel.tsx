import type { ChangeEvent } from 'react'
import { DEFAULT_CHANNEL_MIXER } from './config'
import { PanelSection } from './PanelSection'
import type { PanelProps } from './types'

const CHANNELS = [
  { channel: 'red', source: 'r', label: 'Red', color: '#f87171' },
  { channel: 'green', source: 'g', label: 'Green', color: '#4ade80' },
  { channel: 'blue', source: 'b', label: 'Blue', color: '#60a5fa' },
] as const

/** Mobile short form of ChannelMixerPanel: each channel's own strength, no cross-mixing */
export function ChannelMixerQuickPanel({ editState, applyChange, applyNestedSliderChange }: PanelProps) {
  const mixer = editState.channelMixer

  return (
    <PanelSection title="Channel Mixer" compact>
      <div className="space-y-2">
        {CHANNELS.map(({ channel, source, label, color }) => (
          <label key={channel} className="flex items-center gap-2">
            <span className="text-[10px] w-10 shrink-0" style={{ color }}>{label}</span>
            <input
              type="range"
              aria-label={label}
              aria-valuetext={`${mixer[channel][source]}%`}
              min={-100}
              max={200}
              value={mixer[channel][source]}
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                applyNestedSliderChange({
                  channelMixer: { ...mixer, [channel]: { ...mixer[channel], [source]: Number(e.target.value) } },
                })
              }
              className="flex-1 accent-indigo-500 h-1"
            />
            <span className="text-[10px] text-zinc-500 w-8 text-right font-mono">{mixer[channel][source]}%</span>
          </label>
        ))}
        <button
          aria-label="Reset channel mixer"
          onClick={() => applyChange({ channelMixer: DEFAULT_CHANNEL_MIXER })}
          className="w-full py-1 text-[10px] text-zinc-500 hover:text-zinc-300 bg-zinc-800/60 hover:bg-zinc-800 rounded-lg transition-colors"
        >
          Reset
        </button>
      </div>
    </PanelSection>
  )
}
