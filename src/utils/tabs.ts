import type { KeyboardEvent } from 'react'

/** Position a key moves to in a row of `count` tabs, or null if it isn't a tab key */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

function handleTabKeys(e: KeyboardEvent<HTMLElement>): void {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')]
  const next = nextTabIndex(e.key, tabs.indexOf(document.activeElement as HTMLElement), tabs.length)
  if (next === null) return
  e.preventDefault()
  tabs[next].focus()
  tabs[next].click()
}

/** Attributes for the row around a set of tabs. Arrow keys move between them. */
export function tabListProps(label: string) {
  return { role: 'tablist', 'aria-label': label, onKeyDown: handleTabKeys } as const
}

/** Only the selected tab is in the Tab order */
export function tabProps(selected: boolean) {
  return { role: 'tab', 'aria-selected': selected, tabIndex: selected ? 0 : -1 } as const
}
