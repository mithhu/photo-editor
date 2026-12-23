/**
 * Names held by open tabs. The browser lets go of them when a tab closes, even
 * after a crash, so they tell reliably what is still in use somewhere.
 */
export interface TabLocks {
  /** Hold a name while this tab is open, or until the returned function is called. Null when another tab has it. */
  hold: (name: string) => Promise<(() => void) | null>
  /** Every name held by any tab */
  held: () => Promise<Set<string>>
}

/** Missing on pages served without https. Then every tab acts as if it is the only one. */
function manager(): LockManager | undefined {
  return typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks
}

export const browserLocks: TabLocks = {
  hold: (name) => {
    const locks = manager()
    if (!locks) return Promise.resolve(() => undefined)
    return new Promise((resolve, reject) => {
      locks.request(name, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null)
          return undefined
        }
        return new Promise<void>((release) => resolve(release))
      }).catch(reject)
    })
  },
  held: async () => {
    const snapshot = await manager()?.query()
    return new Set((snapshot?.held ?? []).map((lock) => lock.name ?? ''))
  },
}

/** Hold a name together with other tabs, for as long as this one is open */
export function shareLock(name: string): void {
  manager()?.request(name, { mode: 'shared' }, () => new Promise<void>(() => undefined)).catch(() => undefined)
}
