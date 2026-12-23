import type { ReactNode } from 'react'

interface PanelCardProps {
  title?: string
  className?: string
  titleGap?: string
  /** Onboarding tour anchor, placed on the title */
  tour?: string
  children: ReactNode
}

/** Bordered box around one group of controls in the desktop sidebar */
export function PanelCard({ title, className = '', titleGap = 'mb-4', tour, children }: PanelCardProps) {
  return (
    <div className={`bg-zinc-900/80 rounded-xl p-4 border border-zinc-800 ${className}`}>
      {title && <h3 data-tour={tour} className={`text-sm font-semibold text-zinc-300 ${titleGap}`}>{title}</h3>}
      {children}
    </div>
  )
}
