import { describe, expect, it } from 'vitest'
import { INITIAL_EDIT_STATE } from '../../constants'
import { FILTER_PRESETS } from '../../data/editorPresets'
import { fromShown, SIMPLE_ADJUSTMENTS, SIMPLE_FILTERS, toShown } from './simpleTools'

describe('simple tools', () => {
  it('show 0 for a photo without edits', () => {
    for (const a of SIMPLE_ADJUSTMENTS) expect(toShown(a, INITIAL_EDIT_STATE[a.key]), a.label).toBe(0)
  })

  it('give back every value the slider can show', () => {
    for (const a of SIMPLE_ADJUSTMENTS) {
      for (let shown = a.oneWay ? 0 : -100; shown <= 100; shown++) expect(toShown(a, fromShown(a, shown))).toBe(shown === 0 ? 0 : shown)
    }
  })

  it('stay in range for stronger settings made with the other tools', () => {
    expect(toShown(SIMPLE_ADJUSTMENTS.find((a) => a.key === 'brightness')!, 2)).toBe(100)
  })

  it('only list filters that exist', () => {
    for (const id of SIMPLE_FILTERS) expect(FILTER_PRESETS.some((p) => p.id === id), id).toBe(true)
  })
})
