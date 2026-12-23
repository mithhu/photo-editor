import { expect, it } from 'vitest'
import { STICKER_CATEGORIES } from '../constants'
import { EMOJI_NAMES } from './emojiNames'

it('names every sticker', () => {
  const unnamed = STICKER_CATEGORIES.flatMap((c) => c.emojis).filter((emoji) => !EMOJI_NAMES[emoji])
  expect(unnamed).toEqual([])
})
