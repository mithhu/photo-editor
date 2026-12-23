import { clickPreview, dragOnPreview, expect, exportPhoto, openPhoto, test, undoButton } from './app'
import { BLEMISH, DARK, GREEN, RED, testPhoto, WHITE } from './photos'
import { colorAt, expectColor } from './pictures'

test('healing and deleting a wand selection are in the export, and undo brings every pixel back', async ({ page }) => {
  await openPhoto(page, testPhoto())
  const before = await exportPhoto(page)
  expectColor(before, BLEMISH.x, BLEMISH.y, DARK)

  await page.keyboard.press('h')
  for (let i = 0; i < 9; i++) await page.keyboard.press(']')
  await clickPreview(page, 0.92, BLEMISH.y)
  await dragOnPreview(page, [BLEMISH.x - 0.02, BLEMISH.y], [BLEMISH.x + 0.02, BLEMISH.y])

  await page.keyboard.press('w')
  await clickPreview(page, 0.15, 0.8)
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape')

  const png = await exportPhoto(page)
  expect([png.width, png.height]).toEqual([1200, 800])
  expectColor(png, BLEMISH.x, BLEMISH.y, GREEN)
  expect(colorAt(png, 0.15, 0.8)[3], 'the deleted area is see-through').toBe(0)
  expectColor(png, 0.15, 0.2, RED)

  const jpeg = await exportPhoto(page, { format: 'JPEG' })
  expectColor(jpeg, 0.15, 0.8, WHITE)

  await undoButton(page).click()
  await undoButton(page).click()
  await expect(undoButton(page)).toBeDisabled()
  const after = await exportPhoto(page)
  expect(after.data.equals(before.data), 'the export is the original again').toBe(true)
})
