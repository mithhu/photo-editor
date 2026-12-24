import type { Page } from '@playwright/test'
import { choosePhoto, collageButton, discardProject, expect, expectSaved, exportPhoto, makeCollage, openPhoto, previewPicture, restoreButton, restoreProject, showAllTools, slider, startNew, test } from './app'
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
  await expect(collageButton(page)).toBeVisible()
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

test('work in two tabs is kept separately, and both can be picked up again', async ({ page, context }) => {
  await openPhoto(page, plainPhoto('red.png', 300, 200, RED))
  await slider(page, 'Brightness').fill('1.2')
  await expectSaved(page)

  const other = await context.newPage()
  await other.goto('/')
  await expect(collageButton(other)).toBeVisible()
  await expect(restoreButton(other), 'a project open in another tab is not offered').toBeHidden()
  await choosePhoto(other, plainPhoto('blue.png', 300, 200, BLUE))
  await slider(other, 'Brightness').fill('0.5')
  await expectSaved(other)

  await slider(page, 'Brightness').fill('1.3')
  await expectSaved(page)
  const red = colorAt(await previewPicture(page), 0.5, 0.5)
  await page.close()
  await other.close()

  const first = await context.newPage()
  await first.goto('/')
  await expect(restoreButton(first)).toHaveCount(2)
  await restoreButton(first).first().click()
  await showAllTools(first)
  await expect(slider(first, 'Brightness')).toHaveValue('1.3')
  expect(colorDistance(colorAt(await previewPicture(first), 0.5, 0.5), red)).toBeLessThanOrEqual(1)

  const second = await context.newPage()
  await second.goto('/')
  await restoreProject(second)
  await expect(slider(second, 'Brightness')).toHaveValue('0.5')
})

test('leaving asks first only while something is unsaved', async ({ page, browserName }) => {
  // The app saves a second after an edit. Slower here, so that a busy machine can still close the page before that.
  await page.addInitScript(() => {
    const original = window.setTimeout.bind(window)
    window.setTimeout = ((run: () => void, delay?: number) => original(run, delay === 1000 ? 5000 : delay)) as typeof window.setTimeout
  })
  await openPhoto(page, plainPhoto('red.png', 300, 200, RED))
  await expectSaved(page)
  // Browsers only ask on pages that were used
  await page.keyboard.press('b')
  await page.keyboard.press('Escape')
  const questions: string[] = []
  page.on('dialog', (dialog) => {
    questions.push(dialog.type())
    void dialog.dismiss()
  })
  await slider(page, 'Brightness').fill('1.3')
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => questions).toEqual(['beforeunload'])
  await expectSaved(page)
  const mayLeave = await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  expect(mayLeave).toBe(true)
  // After one refusal, Playwright's WebKit never closes the page
  if (browserName === 'webkit') return
  const closed = page.waitForEvent('close')
  await page.close({ runBeforeUnload: true })
  await closed
  expect(questions).toHaveLength(1)
})

test('a finished collage does not replace saved work', async ({ page }) => {
  await openPhoto(page, plainPhoto('red.png', 300, 200, RED))
  await slider(page, 'Brightness').fill('1.4')
  await expectSaved(page)
  await page.reload()
  await expect(restoreButton(page)).toBeVisible()

  await makeCollage(page, plainPhoto('blue.png', 300, 200, BLUE))
  await slider(page, 'Contrast').fill('1.2')
  await expectSaved(page)
  await page.reload()
  await expect(restoreButton(page)).toHaveCount(2)
  await restoreButton(page).last().click()
  await showAllTools(page)
  await expect(slider(page, 'Brightness')).toHaveValue('1.4')
})
