export interface NumberRange { min: number; max: number }

/** What is being typed as a value to use right away, or null while it isn't one (empty, or out of range) */
export function usableNumber(draft: string, { min, max }: NumberRange): number | null {
  const value = Math.round(Number(draft))
  return draft.trim() !== '' && Number.isFinite(value) && value >= min && value <= max ? value : null
}

/** The value to settle on when typing ends: the closest allowed one, or null to go back to the last good one */
export function settledNumber(draft: string, { min, max }: NumberRange): number | null {
  const value = Math.round(Number(draft))
  return draft.trim() !== '' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : null
}
