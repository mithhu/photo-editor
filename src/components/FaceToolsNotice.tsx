import React from 'react'
import { useFaceToolsStatus } from '../hooks/useFaceTools'
import { loadFaceMesh } from '../utils/faceMesh'

interface FaceToolsNoticeProps {
  /** The photo was searched and has no face */
  noFace?: boolean
}

/** Explains why face tools do nothing: their model could not be loaded, or there is no face. */
export function FaceToolsNotice({ noFace = false }: FaceToolsNoticeProps): React.JSX.Element | null {
  const status = useFaceToolsStatus()
  if (noFace && status !== 'failed') {
    return (
      <p role="status" className="text-xs text-amber-300 bg-amber-500/10 rounded-lg p-2 mb-3 border border-amber-500/20">
        No face found in this photo, so these tools have no effect.
      </p>
    )
  }
  if (status !== 'failed') return null
  return (
    <div role="status" className="flex items-center gap-2 text-xs text-red-400 bg-red-500/10 rounded-lg p-2 mb-3 border border-red-500/20">
      <span className="flex-1">
        {navigator.onLine === false
          ? 'Face tools need an internet connection the first time you use them. You are offline now, so they have no effect.'
          : 'Face tools could not load, so they have no effect right now. Check your connection.'}
      </span>
      <button
        onClick={() => { loadFaceMesh().catch(() => undefined) }}
        className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
      >
        Try again
      </button>
    </div>
  )
}
