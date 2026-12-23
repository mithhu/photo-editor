import type { SaveState } from '../hooks/useProjectSave'

export function SaveStatus({ saveState }: { saveState: SaveState }): React.JSX.Element | null {
  if (saveState.status === 'idle') return null
  if (saveState.status === 'failed') {
    return (
      <div role="alert" className="px-4 py-1.5 text-center text-xs text-red-400 bg-red-500/10 border-b border-red-500/20">
        {saveState.message}
      </div>
    )
  }
  return (
    <div className="relative z-10 h-0 pointer-events-none">
      <span className="absolute top-0.5 left-3 lg:left-5 text-[10px] text-zinc-500">
        {saveState.status === 'saved' ? 'Saved' : 'Saving…'}
      </span>
    </div>
  )
}
