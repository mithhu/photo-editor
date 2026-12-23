import { useEffect } from 'react'

/**
 * Escape closes the dialog, and no key reaches the editor's shortcuts, so undo
 * or delete cannot change the photo behind it. Typing in fields still works.
 */
export function useDialogKeys(onClose: () => void): void {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent): void => {
      e.stopPropagation()
      if (e.key === 'Escape') onClose()
    }
    // Capture, so this runs before the editor's own window listeners.
    window.addEventListener('keydown', handleKey, true)
    return () => window.removeEventListener('keydown', handleKey, true)
  }, [onClose])
}
