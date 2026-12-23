import { expect, openPhoto, runBatch, slider, test } from './app'
import { BLUE, plainPhoto, RED } from './photos'
import { brightness } from './pictures'

test('batch keeps every photo\'s own size and applies the edits', async ({ page }) => {
  await openPhoto(page, plainPhoto('first.png', 300, 200, RED))
  await slider(page, 'Brightness').fill('1.4')
  const files = await runBatch(page, [
    plainPhoto('wide.png', 1500, 400, RED),
    plainPhoto('tall.png', 240, 360, BLUE),
  ])

  expect(files.map(({ width, height }) => [width, height])).toEqual([[1500, 400], [240, 360]])
  const [red, blue] = [RED, BLUE].map(([r, g, b]) => (r + g + b) / 3)
  expect(brightness(files[0], 0.5, 0.5)).toBeGreaterThan(red + 20)
  expect(brightness(files[1], 0.5, 0.5)).toBeGreaterThan(blue + 20)
})
