import type { ReactNode } from 'react'
import { FILTER_PRESETS } from '../constants'
import type { BatchChoices } from '../render/batch'
import { FILTER_CATEGORIES } from './panels/config'

const SIZES = [
  { value: 0, label: 'Keep size' },
  { value: 3000, label: 'Up to 3000 px' },
  { value: 2048, label: 'Up to 2048 px' },
  { value: 1080, label: 'Up to 1080 px' },
]

const SELECT = 'bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1.5 text-sm text-zinc-200 disabled:opacity-50'

function Choice({ label, children }: { label: string; children: ReactNode }): React.JSX.Element {
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-400">
      {label}
      {children}
    </label>
  )
}

interface BatchChoicesPanelProps {
  choices: BatchChoices
  onChange: (choices: BatchChoices) => void
  /** Edits made in the editor will be applied, so there is nothing else to choose for the look */
  hasEdits: boolean
  disabled: boolean
}

/** What to do with the photos of a batch, next to or instead of the edits from the editor */
export function BatchChoicesPanel({ choices, onChange, hasEdits, disabled }: BatchChoicesPanelProps): React.JSX.Element {
  return (
    <section aria-label="What to do" className="mb-4 p-3 rounded-xl bg-zinc-900 border border-zinc-800">
      <p className="text-sm text-zinc-300 mb-3">
        {hasEdits
          ? 'Your edits from the editor will be applied to every photo.'
          : 'You have no edits to copy. Choose what to do with your photos here, or go back, edit one photo and then choose Batch to copy its edits.'}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {!hasEdits && (
          <>
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input
                type="checkbox"
                checked={choices.enhance}
                disabled={disabled}
                onChange={(e) => onChange({ ...choices, enhance: e.target.checked })}
                className="accent-indigo-500 w-4 h-4 rounded"
              />
              Enhance light and color
            </label>
            <Choice label="Filter">
              <select value={choices.preset} disabled={disabled} onChange={(e) => onChange({ ...choices, preset: e.target.value })} className={SELECT}>
                <option value="none">None</option>
                {FILTER_CATEGORIES.map((category) => (
                  <optgroup key={category} label={category}>
                    {FILTER_PRESETS.filter((p) => p.category === category).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </Choice>
          </>
        )}
        <Choice label="Size">
          <select value={choices.maxSide} disabled={disabled} onChange={(e) => onChange({ ...choices, maxSide: Number(e.target.value) })} className={SELECT}>
            {SIZES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Choice>
        <Choice label="Save as">
          <select value={choices.format} disabled={disabled} onChange={(e) => onChange({ ...choices, format: e.target.value === 'png' ? 'png' : 'auto' })} className={SELECT}>
            <option value="auto">JPEG (PNG if see-through)</option>
            <option value="png">PNG</option>
          </select>
        </Choice>
      </div>
    </section>
  )
}
