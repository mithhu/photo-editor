import { expect, it } from 'vitest'
import { settledNumber, usableNumber } from './numberDraft'

const range = { min: 10, max: 500 }

it('uses a number as soon as it is allowed', () => {
  expect(['', ' ', '1', '12', '120', '1200', '-', '45.6'].map((s) => usableNumber(s, range))).toEqual([null, null, null, 12, 120, null, null, 46])
})

it('settles on the closest allowed number, or on nothing', () => {
  expect(['', '1', '120', '1200', '-5', 'x'].map((s) => settledNumber(s, range))).toEqual([null, 10, 120, 500, 10, null])
})
