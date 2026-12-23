import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

let openDialogs = 0

function setPageInert(change: 1 | -1): void {
  openDialogs += change
  document.getElementById('root')?.toggleAttribute('inert', openDialogs > 0)
}

function focusableIn(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0
  )
}

/**
 * Keyboard and focus behaviour for a modal dialog: focus moves in, Tab stays in,
 * Escape closes, and focus returns to where it was. The page behind can't be
 * reached, and its shortcuts don't fire, so undo or delete can't change the photo
 * unseen. The dialog must be rendered outside #root (see Dialog.tsx).
 */
export function useDialog(panelRef: RefObject<HTMLElement | null>, onClose?: () => void): void {
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose })

  useLayoutEffect(() => {
    const opener = document.activeElement
    setPageInert(1)
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      setPageInert(-1)
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [panelRef])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent): void => {
      // The editor's shortcuts listen on window, which comes after document
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        onCloseRef.current?.()
        return
      }
      const panel = panelRef.current
      if (e.key !== 'Tab' || !panel) return
      const items = focusableIn(panel)
      const active = document.activeElement
      const edge = e.shiftKey ? items[0] : items[items.length - 1]
      if (!items.length || active === edge || !panel.contains(active) || (e.shiftKey && active === panel)) {
        e.preventDefault()
        const next = e.shiftKey ? items[items.length - 1] : items[0]
        next?.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [panelRef])
}
