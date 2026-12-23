import { expect, it } from 'vitest'
import { newText, spotForNewText } from '../data/newText'
import { addTried, withoutTried } from './triedText'

it('replaces a tried text until it is changed', () => {
  const own = newText('own', {})
  const first = addTried([own], [newText('a', {}), newText('b', {})])
  const second = addTried(withoutTried(first), [newText('c', {})])
  expect(second.map((t) => t.id)).toEqual(['own', 'c'])
  const moved = second.map((t) => (t.id === 'c' ? { ...t, x: 0.2 } : t))
  expect(addTried(withoutTried(moved), [newText('d', {})]).map((t) => t.id)).toEqual(['own', 'c', 'd'])
  // Undo returns to the first list, whose texts were never changed
  expect(withoutTried(first).map((t) => t.id)).toEqual(['own'])
})

it('gives each new text its own spot', () => {
  const texts = [newText('0', {})]
  for (let i = 1; i < 12; i++) texts.push(newText(String(i), spotForNewText(texts)))
  expect(new Set(texts.map((t) => `${t.x.toFixed(2)},${t.y.toFixed(2)}`)).size).toBe(12)
  for (const t of texts) expect(t.x > 0.1 && t.x < 0.9 && t.y > 0.1 && t.y < 0.95).toBe(true)
  expect(spotForNewText([newText('far', { y: 0.9 })])).toEqual({ x: 0.5, y: 0.5 })
})
