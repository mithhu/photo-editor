import { useState } from 'react'
import { Slider } from './Slider'
import type { HSLChannel } from '../types'

interface HSLColorDef {
  id: string
  label: string
  color: string
}

const HSL_COLORS: HSLColorDef[] = [
  { id: 'red', label: 'R', color: '#ef4444' },
  { id: 'orange', label: 'O', color: '#f97316' },
  { id: 'yellow', label: 'Y', color: '#eab308' },
  { id: 'green', label: 'G', color: '#22c55e' },
  { id: 'cyan', label: 'C', color: '#06b6d4' },
  { id: 'blue', label: 'B', color: '#3b82f6' },
  { id: 'purple', label: 'P', color: '#a855f7' },
  { id: 'magenta', label: 'M', color: '#ec4899' },
]

interface HSLPanelProps {
  hsl: Record<string, HSLChannel> | undefined
  onChange: (color: string, channel: keyof HSLChannel, value: number) => void
}

export function HSLPanel({ hsl, onChange }: HSLPanelProps) {
  const [activeColor, setActiveColor] = useState<string>('red')
  const active: HSLChannel = hsl?.[activeColor] ?? { h: 0, s: 0, l: 0 }

  return (
    <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
      <h3 className="text-sm font-semibold text-zinc-300 mb-4">HSL / Color</h3>
      <div role="group" aria-label="Color to change" className="flex gap-1.5 mb-4 justify-center">
        {HSL_COLORS.map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveColor(c.id)}
            aria-label={c.id}
            aria-pressed={activeColor === c.id}
            className="dot w-7 h-7 rounded-full text-zinc-950 flex items-center justify-center text-[10px] font-bold transition-all"
            style={{
              backgroundColor: c.color,
              boxShadow: activeColor === c.id ? '0 0 0 2px #fff' : 'none',
              opacity: activeColor === c.id ? 1 : 0.6,
            }}
            title={c.id}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="space-y-4">
        <Slider
          label="Hue"
          name={`${activeColor} hue`}
          value={active.h}
          onChange={(v) => onChange(activeColor, 'h', v)}
          min={-1}
          max={1}
          defaultValue={0}
        />
        <Slider
          label="Saturation"
          name={`${activeColor} saturation`}
          value={active.s}
          onChange={(v) => onChange(activeColor, 's', v)}
          min={-1}
          max={1}
          defaultValue={0}
        />
        <Slider
          label="Luminance"
          name={`${activeColor} luminance`}
          value={active.l}
          onChange={(v) => onChange(activeColor, 'l', v)}
          min={-1}
          max={1}
          defaultValue={0}
        />
      </div>
    </div>
  )
}
