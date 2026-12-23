import { describe, expect, it } from 'vitest'
import { fitAboveCover } from './photoFit'

describe('fitAboveCover', () => {
  it('leaves the photo alone when nothing covers it', () => {
    expect(fitAboveCover(700, 0, 600)).toEqual({ scale: 1, lift: 0 })
  })

  it('only moves a photo that fits in the space left', () => {
    expect(fitAboveCover(700, 300, 250)).toEqual({ scale: 1, lift: 150 })
  })

  it('shrinks a photo that does not fit', () => {
    expect(fitAboveCover(700, 300, 800)).toEqual({ scale: 0.5, lift: 150 })
  })

  it('never shrinks it out of sight', () => {
    expect(fitAboveCover(200, 200, 180).scale).toBe(0.3)
  })
})
