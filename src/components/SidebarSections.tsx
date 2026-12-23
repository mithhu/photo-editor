import { useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface SidebarSection {
  id: string
  label: string
  /** Onboarding tour anchors that are inside, for when the section is closed */
  tour?: string
  /** Closed sections stay one click away and keep the column short */
  startsOpen?: boolean
  content: ReactNode
}

const STORAGE_KEY = 'photosai-open-sections'

function readChoices(): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return typeof saved === 'object' && saved !== null ? { ...saved } : {}
  } catch {
    return {}
  }
}

/**
 * A row of links over a scrolling column of sections that open and close.
 * What someone opened or closed is remembered in their browser. Closed panels
 * are only hidden, so work and settings in them carry on.
 */
export function SidebarSections({ sections }: { sections: SidebarSection[] }): React.JSX.Element {
  const [choices, setChoices] = useState<Record<string, boolean>>(readChoices)
  /** The one link Tab stops at; arrow keys move between them */
  const [tabStop, setTabStop] = useState<string>(sections[0].id)
  const columnRef = useRef<HTMLDivElement>(null)

  const setOpen = useCallback((id: string, open: boolean): void => {
    setChoices((prev) => {
      const next = { ...prev, [id]: open }
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch { /* storage unavailable, so this only lasts until the page closes */ }
      return next
    })
  }, [])

  const jumpTo = (id: string): void => {
    setTabStop(id)
    setOpen(id, true)
    // After the section has opened, or there may not be enough below it to scroll that far
    requestAnimationFrame(() => {
      const column = columnRef.current
      const header = column?.querySelector<HTMLElement>(`#section-${id}`)
      if (!column || !header) return
      // scrollIntoView would also move the page around the column
      column.scrollTop += header.getBoundingClientRect().top - column.getBoundingClientRect().top
      header.focus({ preventScroll: true })
    })
  }

  const handleKey = (e: KeyboardEvent<HTMLElement>): void => {
    const links = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    const at = links.indexOf(e.target as HTMLButtonElement)
    const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: links.length - 1 }[e.key]
    if (next === undefined || at < 0) return
    e.preventDefault()
    const index = (next + links.length) % links.length
    setTabStop(sections[index].id)
    links[index].focus()
  }

  return (
    <>
      <nav aria-label="Jump to tools" className="shrink-0 pb-3">
        <div id="section-links" role="toolbar" aria-label="Jump to tools" onKeyDown={handleKey} className="grid grid-cols-4 gap-1">
          {sections.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              tabIndex={tabStop === id ? 0 : -1}
              onClick={() => jumpTo(id)}
              className="py-1.5 text-xs rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors truncate"
            >
              {label}
            </button>
          ))}
        </div>
      </nav>
      <div ref={columnRef} className="flex-1 min-h-0 overflow-y-auto space-y-4">
        {sections.map(({ id, label, tour, startsOpen, content }) => {
          const open = choices[id] ?? !!startsOpen
          return (
            <section key={id} aria-labelledby={`section-${id}`}>
              <button
                id={`section-${id}`}
                type="button"
                data-tour={tour}
                aria-expanded={open}
                aria-controls={`section-${id}-tools`}
                onClick={() => setOpen(id, !open)}
                className="w-full flex items-center justify-between px-2 py-2 text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200 rounded-lg transition-colors focus-visible:-outline-offset-2"
              >
                {label}
                <svg aria-hidden viewBox="0 0 20 20" className={`w-4 h-4 transition-transform ${open ? '' : '-rotate-90'}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 8l5 5 5-5" /></svg>
              </button>
              <div id={`section-${id}-tools`} hidden={!open} className="pt-1 space-y-6">
                {content}
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}
