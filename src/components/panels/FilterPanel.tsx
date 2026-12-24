import { FILTER_PRESETS } from '../../constants'
import { CategoryChips } from './CategoryChips'
import { FILTER_CATEGORIES } from './config'
import type { PanelProps } from './types'

interface FilterPanelProps extends PanelProps {
  previews: Record<string, string>
  previewsLoading: boolean
  category: string
  onCategoryChange: (category: string) => void
}

export function FilterPanel({ editState, applyChange, previews, previewsLoading, category, onCategoryChange, compact }: FilterPanelProps) {
  return (
    <>
      <CategoryChips label="Filter categories" categories={FILTER_CATEGORIES} active={category} onSelect={onCategoryChange} compact={compact} />
      <div role="group" aria-label="Filters" className={compact ? 'flex gap-3 overflow-x-auto pb-1 scrollbar-none' : 'grid grid-cols-3 gap-3'}>
        {FILTER_PRESETS.filter((p) => p.category === 'all' || p.category === category).map((p) => {
          const isActive = editState.preset === p.id
          return (
            <button
              key={p.id}
              onClick={() => applyChange((s) => (s.preset === p.id ? s : { ...s, preset: p.id, filterStrength: 1 }))}
              aria-pressed={isActive}
              className={`flex flex-col items-center ${compact ? 'shrink-0 gap-1' : 'gap-1.5 group'}`}
            >
              <div
                className={`overflow-hidden border-2 transition-colors ${compact ? 'w-10 h-10 rounded-full' : 'w-[48px] h-[48px] rounded-lg'} ${
                  isActive ? 'border-indigo-500' : 'border-zinc-700 group-hover:border-zinc-500'
                }`}
              >
                {previews[p.id] ? (
                  <img src={previews[p.id]} alt="" className="w-full h-full object-cover" draggable={false} />
                ) : (
                  <div className={`w-full h-full ${previewsLoading ? 'animate-pulse' : ''} bg-zinc-700`} />
                )}
              </div>
              <span
                className={`text-[10px] leading-tight transition-colors ${
                  isActive ? 'text-indigo-400 font-medium' : 'text-zinc-400 group-hover:text-zinc-300'
                }`}
              >
                {p.name}
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
