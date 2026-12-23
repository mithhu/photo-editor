import type { Page } from '@playwright/test'
import { choosePhoto, discardProject, expect, expectSaved, exportPhoto, openPhoto, previewPicture, restoreButton, restoreProject, slider, startNew, test } from './app'
import { BLUE, largePhoto, plainPhoto, RED } from './photos'
import { brightness, colorAt, colorDistance, expectSameLook } from './pictures'

test('a large photo and its edits come back after a reload', async ({ page }) => {
  const photo = largePhoto()
  expect(photo.buffer.length, 'too big for the storage used before').toBeGreaterThan(6_000_000)
  await openPhoto(page, photo)
  await slider(page, 'Brightness').fill('1.4')
  await expectSaved(page)
  const before = await previewPicture(page)

  await page.reload()
  await restoreProject(page)
  await expect(slider(page, 'Brightness')).toHaveValue('1.4')
  expectSameLook(await previewPicture(page), before, 1)

  const file = await exportPhoto(page)
  expect([file.width, file.height]).toEqual([2400, 1600])
  // Averages of the noise: 50 to 113 on the left, 120 to 183 on the right
  expect(brightness(file, 0.25, 0.5, 60)).toBeGreaterThan(100)
  expect(brightness(file, 0.75, 0.5, 60)).toBeGreaterThan(190)
})

async function expectNothingToRestore(page: Page): Promise<void> {
  await page.reload()
  await expect(page.getByText(/drop an image|upload/i).first()).toBeVisible()
  // The offer appears once the browser has looked up the save, so give it time to
  await page.waitForTimeout(1500)
  await expect(restoreButton(page)).toBeHidden()
}

test('New and Discard forget the saved photo', async ({ page }) => {
  const photo = plainPhoto('red.png', 300, 200, RED)
  await openPhoto(page, photo)
  await expectSaved(page)
  await startNew(page)
  await expectNothingToRestore(page)

  await choosePhoto(page, photo)
  await expectSaved(page)
  await page.reload()
  await discardProject(page)
  await expect(restoreButton(page)).toBeHidden()
  await expectNothingToRestore(page)
})

test('two tabs never mix one tab\'s photo with the other\'s edits', async ({ page, context }) => {
  await openPhoto(page, plainPhoto('red.png', 300, 200, RED))
  await expectSaved(page)

  const other = await context.newPage()
  await openPhoto(other, plainPhoto('blue.png', 300, 200, BLUE))
  await slider(other, 'Brightness').fill('0.5')
  await expectSaved(other)

  await slider(page, 'Brightness').fill('1.3')
  await expectSaved(page)
  const red = colorAt(await previewPicture(page), 0.5, 0.5)

  const reopened = await context.newPage()
  await reopened.goto('/')
  await restoreProject(reopened)
  await expect(slider(reopened, 'Brightness')).toHaveValue('1.3')
  expect(colorDistance(colorAt(await previewPicture(reopened), 0.5, 0.5), red)).toBeLessThanOrEqual(1)
})
