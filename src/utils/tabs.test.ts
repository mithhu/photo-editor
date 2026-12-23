import { describe, expect, it } from 'vitest'
import { nextTabIndex } from './tabs'

describe('nextTabIndex', () => {
  it('moves with the arrows and wraps at both ends', () => {
    expect(nextTabIndex('ArrowRight', 0, 3)).toBe(1)
    expect(nextTabIndex('ArrowRight', 2, 3)).toBe(0)
    expect(nextTabIndex('ArrowLeft', 0, 3)).toBe(2)
  })

  it('jumps to the ends', () => {
    expect(nextTabIndex('Home', 2, 3)).toBe(0)
    expect(nextTabIndex('End', 0, 3)).toBe(2)
  })

  it('leaves other keys alone', () => {
    expect(nextTabIndex('Enter', 1, 3)).toBeNull()
    expect(nextTabIndex('Tab', 1, 3)).toBeNull()
  })
})
