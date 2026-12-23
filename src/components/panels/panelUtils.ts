import type { EditUpdater } from './types'
import type { EditState } from '../../types'

type GroupKey = 'tiltShift' | 'grain' | 'selectiveColor' | 'lightLeak' | 'gradientMap' | 'perspective' | 'frame' | 'resize'

/** Change some fields of one nested settings group, leaving the rest alone */
export function patchGroup<K extends GroupKey>(apply: (updater: EditUpdater) => void, key: K, patch: Partial<EditState[K]>): void {
  apply((s) => ({ ...s, [key]: { ...s[key], ...patch } }))
}

/** Colours of an on/off or pick-one button */
export function optionClass(active: boolean, compact?: boolean): string {
  if (active) return 'bg-indigo-500 text-zinc-900 font-medium'
  return compact ? 'bg-zinc-700 text-zinc-300' : 'bg-zinc-700 hover:bg-zinc-600 text-zinc-300'
}

/** Plain grey button such as "Reset Crop" */
export function actionClass(compact?: boolean): string {
  return `py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg ${compact ? 'text-xs' : 'text-sm transition-colors'}`
}

/** Sideways-scrolling row of pills used by the mobile tray */
export const PILL_ROW = 'flex gap-2 overflow-x-auto pb-1 scrollbar-none'

export const ERROR_BOX = 'mt-2 text-xs text-red-400 bg-red-500/10 rounded-lg p-2 border border-red-500/20'
