import React from 'react'
import { aiJobs, useAiJobs, type AiJobKind } from '../state/aiJobs'

/** Progress of an AI tool while it runs, then how it went. */
export function JobStatus({ kind, canCancel = false }: { kind: AiJobKind; canCancel?: boolean }): React.JSX.Element | null {
  const { running, outcome } = useAiJobs()

  if (running?.kind === kind) {
    return (
      <div className="mt-2 space-y-1.5 bg-indigo-500/10 rounded-lg p-2 border border-indigo-500/20">
        <div className="flex items-center gap-2 text-xs text-indigo-400">
          <div className="w-3 h-3 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin shrink-0" />
          <span className="flex-1 min-w-0 break-words">{running.message || 'Working...'}</span>
          {running.percent !== null && <span>{running.percent}%</span>}
          {canCancel && (
            <button onClick={aiJobs.cancel} className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors">
              Cancel
            </button>
          )}
        </div>
        {running.percent !== null && (
          <div role="progressbar" aria-label={running.message || 'Working'} aria-valuenow={running.percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 bg-zinc-700 rounded-full overflow-hidden">
            <div className="h-full bg-indigo-500 rounded-full transition-all duration-300" style={{ width: `${running.percent}%` }} />
          </div>
        )}
      </div>
    )
  }

  if (outcome?.kind !== kind) return null
  return outcome.failed
    ? <div role="alert" className="mt-2 text-xs text-red-400 bg-red-500/10 rounded-lg p-2 border border-red-500/20">{outcome.message}</div>
    : <p role="status" className="mt-2 text-xs text-emerald-400">{outcome.message}</p>
}
