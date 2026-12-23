import type { Page } from '@playwright/test'
import { addTextButton, clickPreview, downloadButton, dragOnPreview, expect, exportPhoto, holdBack, openExport, openPhoto, pickCrop, pickRemoveTool, test, undoButton } from './app'
import { BLEMISH, DARK, GREEN, plainPhoto, RED, testPhoto, WHITE } from './photos'
import { colorAt, decodeDownload, expectColor } from './pictures'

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

const removeBlemish = (page: Page): Promise<void> => dragOnPreview(page, [BLEMISH.x - 0.02, BLEMISH.y], [BLEMISH.x + 0.02, BLEMISH.y])

test('export waits for a removal that is still running', async ({ page }) => {
  const finish = await holdBack(page, 'inpaintWorker')
  await openPhoto(page, testPhoto())
  await pickRemoveTool(page)
  await removeBlemish(page)
  const dialog = await openExport(page)
  await expect(dialog.getByRole('status').filter({ hasText: /waiting for the removal/i })).toBeVisible()
  await expect(downloadButton(dialog)).toBeHidden()
  finish()
  const downloading = page.waitForEvent('download')
  await downloadButton(dialog).click()
  expectColor(await decodeDownload(page, await downloading), BLEMISH.x, BLEMISH.y, GREEN)
})

test('without waiting, the export has the photo as it is, and follows when the removal finishes', async ({ page }) => {
  const finish = await holdBack(page, 'inpaintWorker')
  await openPhoto(page, testPhoto())
  await pickRemoveTool(page)
  await removeBlemish(page)
  const dialog = await openExport(page)
  await dialog.getByRole('button', { name: /don.t wait/i }).click()
  await expect(downloadButton(dialog)).toBeEnabled()
  finish()
  await expect(page.getByText('Removing…')).toBeHidden()
  const downloading = page.waitForEvent('download')
  await downloadButton(dialog).click()
  expectColor(await decodeDownload(page, await downloading), BLEMISH.x, BLEMISH.y, GREEN)
})

test('noise reduction keeps the retouching, and undo brings both steps back one by one', async ({ page }) => {
  const finish = await holdBack(page, 'denoiseWorker')
  await openPhoto(page, testPhoto())
  await pickRemoveTool(page)
  await removeBlemish(page)
  await expect(undoButton(page)).toBeEnabled()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^reduce noise$/i }).click()
  await expect(page.getByRole('button', { name: /^reduce noise$/i }), 'it runs').toBeHidden()
  finish()
  await expect(page.getByRole('button', { name: /^reduce noise$/i })).toBeEnabled()
  expectColor(await exportPhoto(page), BLEMISH.x, BLEMISH.y, GREEN)
  await undoButton(page).click()
  expectColor(await exportPhoto(page), BLEMISH.x, BLEMISH.y, GREEN)
  await undoButton(page).click()
  await expect(undoButton(page)).toBeDisabled()
  expectColor(await exportPhoto(page), BLEMISH.x, BLEMISH.y, DARK)
})

test('the Remove brush grows with the zoom, and its messages can be clicked', async ({ page }) => {
  await openPhoto(page, plainPhoto('tall.png', 200, 600, RED))
  await pickRemoveTool(page)
  const photoArea = page.getByRole('main', { name: 'Photo' })
  const brushWidth = async (): Promise<number> => Number(/width%3D%22(\d+)/.exec(await photoArea.getAttribute('style') ?? '')?.[1])
  const before = await brushWidth()
  await page.getByRole('button', { name: /zoom in/i }).click()
  await expect.poll(brushWidth).toBeGreaterThan(before)

  await clickPreview(page, -0.6, 0.5)
  const message = photoArea.getByRole('alert')
  await expect(message).toBeVisible()
  await message.evaluate((element) => { element.dataset.seen = 'yes' })
  await message.locator('span').first().click()
  await expect(message, 'the click did not start another removal').toHaveAttribute('data-seen', 'yes')
})

test('text hidden while cropping can\'t be dragged', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await addTextButton(page).click()
  await dragOnPreview(page, [0.5, 0.5], [0.08, 0.5])
  await pickCrop(page, '1:1')
  const done = page.getByRole('button', { name: /done cropping/i }).first()
  await expect(done).toBeVisible()
  await dragOnPreview(page, [0.08, 0.5], [0.12, 0.3])
  // Moving the text would have ended the cropping
  await expect(done).toBeVisible()
})

test('the eraser takes away drawings but never the photo', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await page.keyboard.press('b')
  for (let i = 0; i < 4; i++) await page.keyboard.press(']')
  await dragOnPreview(page, [0.05, 0.2], [0.3, 0.2])
  await page.keyboard.press('e')
  await dragOnPreview(page, [0.2, 0.1], [0.2, 0.3])

  const file = await exportPhoto(page)
  expectColor(file, 0.1, 0.2, WHITE)
  expectColor(file, 0.2, 0.2, RED)
  expectColor(file, 0.2, 0.12, RED)
})
