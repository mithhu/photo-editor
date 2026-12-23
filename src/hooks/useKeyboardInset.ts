import { useEffect, useState } from 'react'

/** Anything smaller is the browser's own toolbar moving */
const MIN_KEYBOARD = 120

/**
 * Pixels of the page's bottom edge hidden by the on-screen keyboard. Phones lay the
 * keyboard over the page, so anything fixed to the bottom ends up underneath it.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState<number>(0)

  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = (): void => {
      const hidden = window.innerHeight - viewport.height - viewport.offsetTop
      // A pinch-zoomed page also shows less than the window, but no keyboard
      const isKeyboard = viewport.scale < 1.05 && window.innerHeight - viewport.height > MIN_KEYBOARD
      setInset(isKeyboard ? Math.max(0, Math.round(hidden)) : 0)
    }
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    }
  }, [])

  return inset
}
