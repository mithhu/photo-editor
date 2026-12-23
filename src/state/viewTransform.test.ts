import { describe, expect, it } from 'vitest'
import { FIT_VIEW, isFitted, panBy, wheelZoomFactor, zoomAt, type View } from './viewTransform'

const photo = { w: 800, h: 600 }
/** Screen offset of a photo point, given as its offset from the photo's centre */
const onScreen = (v: View, x: number, y: number): number[] => [v.zoom * (x + v.panX), v.zoom * (y + v.panY)]
/** Photo point under a screen offset */
const under = (v: View, x: number, y: number): [number, number] => [x / v.zoom - v.panX, y / v.zoom - v.panY]

describe('zoomAt', () => {
  it('keeps the spot under the cursor in place, step after step', () => {
    let view = FIT_VIEW
    const spot = under(view, 390, -290)
    for (let i = 0; i < 20; i++) {
      view = zoomAt(view, view.zoom * 1.05, { x: 390, y: -290 }, photo)
      const [x, y] = onScreen(view, ...spot)
      expect(x).toBeCloseTo(390)
      expect(y).toBeCloseTo(-290)
    }
    expect(view.zoom).toBeGreaterThan(2)
  })

  it('stays within its limits', () => {
    expect(zoomAt(FIT_VIEW, 100, { x: 0, y: 0 }, photo).zoom).toBe(4)
    expect(zoomAt(FIT_VIEW, 0.01, { x: 50, y: 50 }, photo)).toEqual({ zoom: 0.5, panX: 0, panY: 0 })
  })

  it('returns to the centre when zoomed back out', () => {
    let view = zoomAt(FIT_VIEW, 3, { x: 300, y: 200 }, photo)
    expect(isFitted(view)).toBe(false)
    view = zoomAt(view, 1.001, { x: -300, y: 0 }, photo)
    expect(isFitted(view)).toBe(true)
  })
})

describe('panBy', () => {
  it('follows the pointer at any zoom', () => {
    const view = { zoom: 2, panX: 10, panY: 0 }
    const before = onScreen(view, 5, 5)
    const after = onScreen(panBy(view, 30, -12, photo), 5, 5)
    expect([after[0] - before[0], after[1] - before[1]]).toEqual([30, -12])
  })

  it('cannot lose the photo', () => {
    expect(panBy({ zoom: 2, panX: 0, panY: 0 }, 1e6, -1e6, photo)).toMatchObject({ panX: 400, panY: -300 })
    expect(panBy(FIT_VIEW, 100, 100, photo)).toEqual(FIT_VIEW)
  })
})

describe('wheelZoomFactor', () => {
  const wheel = (deltaY: number, ctrlKey = false, deltaMode = 0): number => wheelZoomFactor({ deltaY, ctrlKey, deltaMode })

  it('is the same for one big scroll as for many small ones', () => {
    expect(wheel(4) ** 25).toBeCloseTo(wheel(100))
    expect(wheel(-100)).toBeGreaterThan(1.1)
    expect(wheel(-100)).toBeLessThan(1.3)
    expect(wheel(100) * wheel(-100)).toBeCloseTo(1)
  })

  it('understands lines, pinches and wild values', () => {
    expect(wheel(3, false, 1)).toBeCloseTo(wheel(48))
    expect(wheel(-2, true)).toBeCloseTo(1.02)
    expect(wheel(-100, true)).toBeLessThan(1.3)
    expect(wheel(-1e5)).toBeLessThan(1.5)
  })
})
