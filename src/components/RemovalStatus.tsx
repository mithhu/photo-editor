import type { RemovalProgress } from './useObjectRemoval'

interface RemovalStatusProps {
  job: RemovalProgress | null
  onCancel: () => void
  onDismiss: () => void
}

/** Progress of a removal, or why it could not be done or did little */
export function RemovalStatus({ job, onCancel, onDismiss }: RemovalStatusProps) {
  if (!job) return null
  const failed = job.status === 'failed'
  const running = job.status === 'running'
  return (
    <div
      role={failed ? 'alert' : 'status'}
      // The canvas behind it paints on press
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={`absolute top-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 max-w-[calc(100%-1rem)] px-3 py-1.5 rounded-lg text-xs shadow-lg ${
        failed ? 'bg-red-900/90 text-red-100' : 'bg-zinc-800/95 text-zinc-200'
      }`}
    >
      {running && <span className="w-3.5 h-3.5 shrink-0 border-2 border-zinc-500 border-t-indigo-400 rounded-full animate-spin" />}
      <span>{running ? 'Removing…' : job.message}</span>
      {running && <span aria-hidden="true" className="tabular-nums text-zinc-400">{Math.round(job.fraction * 100)}%</span>}
      <button onClick={running ? onCancel : onDismiss} className="min-h-8 px-2 font-medium underline underline-offset-2 cursor-pointer">
        {running ? 'Cancel' : 'OK'}
      </button>
    </div>
  )
}
