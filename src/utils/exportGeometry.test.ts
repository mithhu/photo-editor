import { describe, expect, it } from 'vitest'
import { computeExportPlacement, describeCutOff } from './exportGeometry'

describe('describeCutOff', () => {
  const photo = { w: 1200, h: 800 }
  const cut = (w: number, h: number, mode: 'fill' | 'fit') => describeCutOff(computeExportPlacement(photo, { w, h }, mode), photo)

  it('says which sides go and how much', () => {
    expect(cut(1080, 1080, 'fill')).toEqual({ sides: 'left and right', percent: 33 })
    expect(cut(820, 312, 'fill')).toEqual({ sides: 'top and bottom', percent: 43 })
  })

  it('is null when all of the photo is kept', () => {
    expect(cut(1080, 1080, 'fit')).toBeNull()
    expect(cut(600, 400, 'fill')).toBeNull()
  })
})
