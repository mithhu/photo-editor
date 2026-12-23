import { addTextButton, dragOnPreview, expect, exportPhoto, openPhoto, pickCrop, pointOnPreview, previewPicture, test, undoButton } from './app'
import { BLUE, plainPhoto, testPhoto } from './photos'
import { expectColor, expectSameLook } from './pictures'

test('zooming and switching tools are not undo steps', async ({ page }) => {
  await openPhoto(page, testPhoto())
  const { x, y } = await pointOnPreview(page, 0.5, 0.5)
  await page.mouse.move(x, y)
  const width = (await pointOnPreview(page, 1, 0)).x - (await pointOnPreview(page, 0, 0)).x
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100)
  await expect(async () => {
    const zoomed = (await pointOnPreview(page, 1, 0)).x - (await pointOnPreview(page, 0, 0)).x
    expect(zoomed).toBeGreaterThan(width * 1.1)
  }).toPass()
  for (const key of ['b', 'e', 'h', 'i', 'w', 'g', ']', '[', 'Escape']) await page.keyboard.press(key)
  await expect(undoButton(page)).toBeDisabled()
})

test('dragging a text is one undo step', async ({ page }) => {
  await openPhoto(page, plainPhoto('plain.png', 600, 400, BLUE))
  const empty = await previewPicture(page)
  await addTextButton(page).click()
  const placed = await previewPicture(page)
  expect(placed.data.equals(empty.data), 'the text shows').toBe(false)

  await dragOnPreview(page, [0.5, 0.5], [0.25, 0.25])
  const moved = await previewPicture(page)
  expectColor(moved, 0.5, 0.5, BLUE)
  expect(moved.data.equals(empty.data), 'the text is still there').toBe(false)

  await undoButton(page).click()
  expect((await previewPicture(page)).data.equals(placed.data), 'one undo puts the text back').toBe(true)
  await undoButton(page).click()
  expect((await previewPicture(page)).data.equals(empty.data), 'the next undo removes it').toBe(true)
  await expect(undoButton(page)).toBeDisabled()
})

test('dragging the crop is one undo step', async ({ page }) => {
  await openPhoto(page, testPhoto())
  const whole = await previewPicture(page)
  await pickCrop(page, 'Custom')
  await dragOnPreview(page, [1, 1], [0.8, 0.8])
  const cropped = await exportPhoto(page)
  expect(cropped.width).toBeLessThan(1150)
  expect(cropped.height).toBeLessThan(770)

  await undoButton(page).click()
  const undone = await exportPhoto(page)
  expect([undone.width, undone.height]).toEqual([1200, 800])
  await undoButton(page).click()
  await expect(undoButton(page)).toBeDisabled()
  expectSameLook(await previewPicture(page), whole, 1)
})
