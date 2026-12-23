interface CategoryChipsProps {
  categories: string[]
  active: string
  /** What the categories are of, for screen readers */
  label: string
  onSelect: (category: string) => void
  compact?: boolean
}

export function CategoryChips({ categories, active, label, onSelect, compact }: CategoryChipsProps) {
  return (
    <div role="group" aria-label={label} className={compact ? 'flex gap-1 mb-1.5 overflow-x-auto scrollbar-none' : 'flex gap-1 flex-wrap mb-2'}>
      {categories.map((cat) => (
        <button
          key={cat}
          onClick={() => onSelect(cat)}
          aria-pressed={active === cat}
          className={`px-2 py-0.5 rounded-full transition-colors capitalize ${compact ? 'shrink-0 text-[9px] pointer-coarse:text-xs pointer-coarse:px-3' : 'text-[10px]'} ${
            active === cat ? 'bg-indigo-500 text-white' : 'bg-zinc-700 text-zinc-300 hover:bg-zinc-600'
          }`}
        >
          {cat}
        </button>
      ))}
    </div>
  )
}
