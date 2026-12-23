interface CategoryChipsProps {
  categories: string[]
  active: string
  onSelect: (category: string) => void
  compact?: boolean
}

export function CategoryChips({ categories, active, onSelect, compact }: CategoryChipsProps) {
  return (
    <div className={`flex gap-1 flex-wrap ${compact ? 'mb-1.5' : 'mb-2'}`}>
      {categories.map((cat) => (
        <button
          key={cat}
          onClick={() => onSelect(cat)}
          className={`px-2 py-0.5 rounded-full transition-colors capitalize ${compact ? 'text-[9px]' : 'text-[10px]'} ${
            active === cat ? 'bg-indigo-500 text-white' : 'bg-zinc-700 text-zinc-400 hover:bg-zinc-600'
          }`}
        >
          {cat}
        </button>
      ))}
    </div>
  )
}
