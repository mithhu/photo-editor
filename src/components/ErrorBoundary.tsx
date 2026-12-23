import { Component, type ReactNode } from 'react'
import { explainFailure, retryFailedParts, type PartFailure } from '../utils/lazyPart'
import { Dialog } from './Dialog'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Shown as a dialog that can be closed, for parts the editor can work without */
  onClose?: () => void
}

interface ErrorBoundaryState {
  failed: boolean
  reason: PartFailure | null
}

const EXPLANATIONS: Record<PartFailure, string> = {
  offline: 'You seem to be offline, and this part has not been downloaded yet. Your work is safe. Connect to the internet, then try again.',
  updated: 'It could not be downloaded, maybe because the app was updated. Reload, then choose Restore to get your saved work back.',
  broken: 'Something went wrong in it. Try again, or reload and choose Restore to get your saved work back.',
}

/** Reaches the site itself: only a page that comes from the network proves there is one */
const pingSite = (): Promise<unknown> => fetch(`/favicon.svg?check=${Date.now()}`, { method: 'HEAD', cache: 'no-store' })

const PRIMARY = 'px-4 py-2 bg-indigo-500 text-white rounded-lg text-sm font-medium'
const SECONDARY = 'px-4 py-2 bg-zinc-700 text-zinc-300 rounded-lg text-sm'

/** Keeps a part that fails to load (offline, or after an update) from blanking the whole app */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false, reason: null }

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { failed: true }
  }

  componentDidCatch(error: unknown): void {
    void explainFailure(error, navigator.onLine, pingSite).then((reason) => this.setState({ reason }))
  }

  retry = (): void => {
    retryFailedParts()
    this.setState({ failed: false, reason: null })
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    const { reason } = this.state
    const { onClose } = this.props
    const close = onClose && (() => {
      onClose()
      this.retry()
    })
    return (
      <Dialog role="alertdialog" label="This part of PhotosAI could not be opened" onClose={close} className="max-w-sm p-5 text-center">
        <p className="text-sm text-zinc-200 mb-1">This part of PhotosAI could not be opened.</p>
        <p role="status" className="text-xs text-zinc-400 mb-4">{reason ? EXPLANATIONS[reason] : 'Finding out why…'}</p>
        <div className="flex gap-2 justify-center">
          {reason !== 'updated' && <button onClick={this.retry} className={reason === 'offline' ? PRIMARY : SECONDARY}>Try again</button>}
          {reason !== 'offline' && <button onClick={() => window.location.reload()} className={PRIMARY}>Reload</button>}
          {close && <button onClick={close} className={SECONDARY}>Close</button>}
        </div>
      </Dialog>
    )
  }
}
