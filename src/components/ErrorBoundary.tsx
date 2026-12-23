import { Component, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
  /** Shown as a dialog that can be closed, for parts the editor can work without */
  onClose?: () => void
}

/** Keeps a part that fails to load (for example after an update) from blanking the whole app */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    const { onClose } = this.props
    return (
      <div role="alert" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-sm p-5 text-center">
          <p className="text-sm text-zinc-200 mb-1">This part of PhotosAI could not be opened.</p>
          <p className="text-xs text-zinc-400 mb-4">The app may have been updated. Reload, then choose Restore to get your saved work back.</p>
          <div className="flex gap-2 justify-center">
            <button onClick={() => window.location.reload()} className="px-4 py-2 bg-indigo-500 text-zinc-900 rounded-lg text-sm font-medium">Reload</button>
            {onClose && (
              <button
                onClick={() => {
                  onClose()
                  this.setState({ failed: false })
                }}
                className="px-4 py-2 bg-zinc-700 text-zinc-300 rounded-lg text-sm"
              >
                Close
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }
}
