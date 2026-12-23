import { useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../utils/useDialog'

interface DialogProps {
  /** Read out when the dialog opens */
  label: string
  /** Escape and a click outside call this; leave it out if the dialog can't be dismissed */
  onClose?: () => void
  /** Use for errors that interrupt */
  role?: 'dialog' | 'alertdialog'
  /** Width and layout of the box */
  className?: string
  children: ReactNode
}

/** Centred box over a dimmed page. It never grows past the screen; long contents scroll. */
export function Dialog({ label, onClose, role = 'dialog', className = 'max-w-sm', children }: DialogProps): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null)
  useDialog(panelRef, onClose)

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm dialog-padding"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={`touch-targets bg-zinc-900 border border-zinc-700 rounded-2xl shadow-2xl w-full max-h-full overflow-y-auto overscroll-contain outline-none ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body
  )
}

interface DialogHeaderProps {
  title: string
  onClose: () => void
  className?: string
}

export function DialogHeader({ title, onClose, className = 'pb-3' }: DialogHeaderProps): React.JSX.Element {
  return (
    <div className={`flex items-center justify-between px-5 pt-5 ${className}`}>
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="-m-2 w-10 h-10 flex items-center justify-center text-zinc-400 hover:text-zinc-200 transition-colors text-xl leading-none"
      >
        &times;
      </button>
    </div>
  )
}
