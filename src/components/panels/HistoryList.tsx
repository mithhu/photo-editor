interface HistoryListProps {
  index: number
  length: number
}

export function HistoryList({ index, length }: HistoryListProps) {
  return (
    <div role="list" aria-label="Edit history" tabIndex={0} className="space-y-1 max-h-40 overflow-y-auto">
      {Array.from({ length }, (_, i) => (
        <div
          key={i}
          role="listitem"
          aria-current={i === index ? 'step' : undefined}
          className={`text-xs px-2 py-1.5 rounded ${i === index ? 'bg-indigo-500/20 text-indigo-400' : 'text-zinc-500'}`}
        >
          {i === 0 ? 'Initial' : `Step ${i}`}
        </div>
      ))}
    </div>
  )
}
