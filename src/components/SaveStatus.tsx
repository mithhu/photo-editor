import { useEffect } from 'react'
import { announce } from '../utils/announce'
import type { SaveState } from '../hooks/useProjectSave'

let hasAnnouncedSave = false

export function SaveStatus({ saveState }: { saveState: SaveState }): React.JSX.Element | null {
  // Saving happens after every edit. Hearing about it once is enough; failures are always announced.
  const isSaved = saveState.status === 'saved'
  useEffect(() => {
    if (!isSaved || hasAnnouncedSave) return
    hasAnnouncedSave = true
    announce('Saved on this device. Your work is saved after each change.')
  }, [isSaved])

  if (saveState.status === 'idle') return null
  if (saveState.status === 'failed') {
    return (
      <div role="alert" className="px-4 py-1.5 text-center text-xs text-red-400 bg-red-500/10 border-b border-red-500/20">
        {saveState.message}
      </div>
    )
  }
  return (
    <div aria-hidden className="relative z-10 h-0 pointer-events-none">
      <span className="absolute top-0.5 left-3 lg:left-5 text-[10px] text-zinc-500">
        {saveState.status === 'saved' ? 'Saved' : 'Saving…'}
      </span>
    </div>
  )
}
