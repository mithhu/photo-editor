export type OpenPhotoMessage = { kind: 'error' | 'note'; text: string }

interface OpenPhotoStatusProps {
  dragging: boolean
  loading: boolean
  message: OpenPhotoMessage | null
  onDismiss: () => void
}

const COVER = 'fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/80 backdrop-blur-sm'

/** Drop hint, progress and messages for photos dropped, pasted or picked */
export function OpenPhotoStatus({ dragging, loading, message, onDismiss }: OpenPhotoStatusProps): React.JSX.Element {
  return (
    <>
      {dragging && (
        <div className={`${COVER} pointer-events-none`}>
          <p className="px-8 py-6 text-lg text-zinc-200 border-2 border-dashed border-indigo-500 rounded-xl">Drop to open this photo</p>
        </div>
      )}
      {loading && (
        <div className={COVER} role="status">
          <div className="text-center">
            <div className="animate-spin w-10 h-10 border-3 border-zinc-600 border-t-indigo-500 rounded-full mx-auto mb-4" />
            <p className="text-sm text-zinc-300">Loading image...</p>
          </div>
        </div>
      )}
      {message && (
        <div
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`fixed z-50 top-14 left-1/2 -translate-x-1/2 w-[min(28rem,calc(100vw-2rem))] flex items-start gap-3 rounded-lg px-4 py-3 text-sm shadow-xl bg-zinc-900 border ${
            message.kind === 'error' ? 'border-red-500/40 text-red-300' : 'border-zinc-700 text-zinc-300'
          }`}
        >
          <p className="flex-1">{message.text}</p>
          <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-zinc-400 hover:text-zinc-200 text-lg leading-none">×</button>
        </div>
      )}
    </>
  )
}
