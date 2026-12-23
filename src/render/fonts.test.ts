import { expect, it } from 'vitest'
import { TEXT_OVERLAY_FONTS } from '../constants'
import { TEMPLATES } from '../data/templates'
import { TEXT_TEMPLATES } from '../data/textTemplates'
import { fontStack } from './fonts'

const used = [
  ...TEXT_OVERLAY_FONTS.map((f) => f.value),
  ...TEMPLATES.flatMap((t) => t.texts.map((o) => o.fontFamily)),
  ...TEXT_TEMPLATES.flatMap((t) => t.overlays.map((o) => o.fontFamily)),
]

it('ends every font in one the browser always has', () => {
  for (const family of used) expect(fontStack(family), family).toMatch(/(^|, )(serif|sans-serif|monospace|cursive|fantasy)$/)
})

it('never replaces Impact with a serif', () => {
  expect(fontStack('Impact')).toMatch(/^Impact,.*, sans-serif$/)
  expect(fontStack('Impact')).not.toMatch(/(^|, )serif/)
})

it('keeps lists and quotes unknown names', () => {
  expect(fontStack('Courier New, monospace')).toMatch(/^'Courier New', .*monospace$/)
  expect(fontStack('My Font')).toBe("'My Font', sans-serif")
  expect(fontStack(undefined)).toBe('sans-serif')
})
