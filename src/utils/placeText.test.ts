import { describe, expect, it } from 'vitest'
import type { TextOverlay } from '../types'
import { TEXT_TEMPLATES } from '../data/textTemplates'
import { TEMPLATES } from '../data/templates'
import { newText } from '../data/newText'
import { wrapText } from '../render/textLayout'
import { keepReadable, placeText, type MeasureText } from './placeText'

/** Every letter 0.6 of the font size wide, as in a wide bold font */
const measure: MeasureText = (t, photo) => {
  const width = (s: string): number => s.length * t.fontSize * 0.6
  const lines = wrapText(t.text, photo.w * 0.96, width)
  return { width: Math.max(...lines.map(width)), height: lines.length * t.fontSize * 1.25, lines: lines.length }
}

const box = (t: TextOverlay, photo: { w: number; h: number }): { left: number; right: number; top: number; bottom: number } => {
  const m = measure(t, photo)
  const a = (Math.abs(t.rotation) * Math.PI) / 180
  const w = m.width * Math.cos(a) + m.height * Math.sin(a), h = m.width * Math.sin(a) + m.height * Math.cos(a)
  return { left: t.x * photo.w - w / 2, right: t.x * photo.w + w / 2, top: t.y * photo.h - h / 2, bottom: t.y * photo.h + h / 2 }
}

const designs = [
  ...TEXT_TEMPLATES.map((t) => [t.name, t.overlays] as const),
  ...TEMPLATES.filter((t) => t.texts.length > 0).map((t) => [t.name, t.texts] as const),
]
const photos = { landscape: { w: 990, h: 660 }, portrait: { w: 440, h: 660 }, 'phone landscape': { w: 374, h: 250 }, 'phone portrait': { w: 300, h: 450 } }

describe.each(Object.entries(photos))('on a %s photo', (_name, photo) => {
  it.each(designs)('%s stays inside and does not overlap itself', (_design, overlays) => {
    const boxes = placeText(overlays.map((o, i) => newText(String(i), o)), [], photo, measure).map((t) => box(t, photo))
    boxes.forEach((b, i) => {
      expect(b.left).toBeGreaterThanOrEqual(-0.5)
      expect(b.right).toBeLessThanOrEqual(photo.w + 0.5)
      expect(b.top).toBeGreaterThanOrEqual(-0.5)
      expect(b.bottom).toBeLessThanOrEqual(photo.h + 0.5)
      for (const c of boxes.slice(i + 1)) {
        expect(b.right <= c.left || c.right <= b.left || b.bottom <= c.top + 0.5 || c.bottom <= b.top + 0.5).toBe(true)
      }
    })
  })
})

describe('placeText', () => {
  const photo = photos.landscape

  it('moves new text off text that is already there', () => {
    const mine = newText('mine', { text: 'Hello', y: 0.5 })
    const [added] = placeText([newText('new', { text: 'World', y: 0.5 })], [mine], photo, measure)
    const a = box(added, photo), b = box(mine, photo)
    expect(a.bottom <= b.top || a.top >= b.bottom).toBe(true)
  })

  it('keeps a design as it is when it fits', () => {
    const text = newText('a', { text: 'Hi', x: 0.3, y: 0.2, fontSize: 30 })
    expect(placeText([text], [], { w: 700, h: 560 }, measure)).toEqual([text])
  })
})

describe('keepReadable', () => {
  const gold = newText('a', { color: '#fde68a' })

  it('keeps a colour that stands out', () => {
    expect(keepReadable(gold, [40, 40, 60])).toBe(gold)
  })

  it('goes dark on a bright photo and white on a dark one', () => {
    expect(keepReadable(gold, [240, 235, 225])).toMatchObject({ color: '#1a1a1a', textShadow: false })
    expect(keepReadable(newText('b', { color: '#a3735a' }), [120, 80, 60])).toMatchObject({ color: '#ffffff', textShadow: true })
  })
})
