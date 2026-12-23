import { useState } from 'react'
import { useUpdateReady } from '../utils/appUpdates'

interface UpdateNoticeProps {
  /** Saves and reloads; resolves when the person decided to stay */
  onUpdate: () => Promise<void>
  className?: string
}

/** Offers a new version of the app. Nothing happens to the open photo until it is accepted. */
export function UpdateNotice({ onUpdate, className = '' }: UpdateNoticeProps): React.JSX.Element | null {
  const ready = useUpdateReady()
  const [dismissed, setDismissed] = useState<boolean>(false)
  const [updating, setUpdating] = useState<boolean>(false)
  if (!ready || dismissed) return null

  const handleUpdate = async (): Promise<void> => {
    setUpdating(true)
    await onUpdate()
    setUpdating(false)
  }

  return (
    <div className={`flex items-center justify-center gap-3 px-4 py-2 bg-indigo-500 text-white text-sm font-medium ${className}`}>
      <span role="status">A new version is available. Reload when you&apos;re ready.</span>
      <button
        onClick={() => void handleUpdate()}
        disabled={updating}
        className="px-3 py-1 bg-zinc-900 text-indigo-400 rounded-lg text-xs font-semibold hover:bg-zinc-800 transition-colors disabled:opacity-60"
      >
        {updating ? 'Saving…' : 'Update Now'}
      </button>
      <button onClick={() => setDismissed(true)} aria-label="Dismiss" className="px-2 py-1 text-white text-lg leading-none">×</button>
    </div>
  )
}
