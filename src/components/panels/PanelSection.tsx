import type { ReactNode } from 'react'

interface PanelSectionProps {
  title: string
  compact?: boolean
  children: ReactNode
}

/** Titled group separated from the controls above it by a line */
export function PanelSection({ title, compact, children }: PanelSectionProps) {
  // Under the tray's own heading, or under a card's
  const Heading = compact ? 'h3' : 'h4'

  return (
    <div className={compact ? 'pt-2 border-t border-zinc-800/50' : 'mt-4 pt-3 border-t border-zinc-700/50'}>
      <Heading className={`text-[10px] font-medium text-zinc-500 uppercase tracking-wide ${compact ? 'mb-1.5' : 'mb-2'}`}>{title}</Heading>
      {children}
    </div>
  )
}
