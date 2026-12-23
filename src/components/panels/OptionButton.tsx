import type { ReactNode } from 'react'
import { optionClass } from './panelUtils'

interface OptionButtonProps {
  active: boolean
  compact?: boolean
  /** Desktop size and shape; the mobile tray always uses a pill */
  className: string
  title?: string
  onClick: () => void
  children: ReactNode
}

/** One choice in a pick-one list (crop ratio, film, frame, light leak) */
export function OptionButton({ active, compact, className, title, onClick, children }: OptionButtonProps) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      title={title}
      className={`${compact ? 'shrink-0 py-1.5 px-3 text-xs rounded-full' : className} transition-colors ${optionClass(active, compact)}`}
    >
      {children}
    </button>
  )
}
