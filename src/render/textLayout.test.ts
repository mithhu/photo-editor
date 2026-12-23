import { describe, expect, it } from 'vitest'
import { isOnText, roomForText, wrapText } from './textLayout'

const measure = (text: string): number => text.length * 10

describe('wrapText', () => {
  it('keeps text that fits, with its own line breaks', () => {
    expect(wrapText('one two\nthree', 100, measure)).toEqual(['one two', 'three'])
  })

  it('breaks long lines between words and loses nothing', () => {
    const text = 'the quick brown fox jumps over it'
    const lines = wrapText(text, 100, measure)
    expect(lines.length).toBeGreaterThan(2)
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(100)
    expect(lines.join(' ')).toBe(text)
  })

  it('leaves a single long word whole', () => {
    expect(wrapText('extraordinarily long', 100, measure)).toEqual(['extraordinarily', 'long'])
  })
})

it('roomForText follows the angle of the text', () => {
  expect(roomForText(0, 800, 600)).toBeCloseTo(768)
  expect(roomForText(90, 800, 600)).toBeCloseTo(576)
})

it('isOnText follows the angle of the text', () => {
  const block = { width: 200, height: 40 }
  expect(isOnText(block, 0, { x: 90, y: 0 })).toBe(true)
  expect(isOnText(block, 0, { x: 0, y: 90 })).toBe(false)
  expect(isOnText(block, 90, { x: 0, y: 90 })).toBe(true)
  expect(isOnText(block, 90, { x: 90, y: 0 })).toBe(false)
})
