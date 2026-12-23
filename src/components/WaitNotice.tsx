import type { PhotoWork } from '../hooks/useFinishedPhoto'

const MESSAGES: Record<PhotoWork, string> = {
  removal: 'Waiting for the removal to finish, so your photo includes it…',
  'ai-tool': 'Waiting for the AI tool to finish, so your photo includes its result…',
}

/** Shown while a dialog waits for work on the photo */
export function WaitNotice({ waitingFor, onSkip }: { waitingFor: PhotoWork | null; onSkip: () => void }): React.JSX.Element | null {
  if (!waitingFor) return null
  return (
    <div className="mx-5 mb-3 px-3 py-2 flex items-center gap-3 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-sm">
      <span role="status" className="flex-1">{MESSAGES[waitingFor]}</span>
      <button onClick={onSkip} className="shrink-0 underline hover:text-indigo-200">Don&apos;t wait</button>
    </div>
  )
}
