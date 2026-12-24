import { closeMobileTool, expect, fixPhotos, exportPhoto, openMobileTool, openPhoto, openSimply, pointOnPreview, previewPicture, slider, test, undoButton } from './app'
import { darkPhoto, testPhoto } from './photos'
import { brightness, expectSameLook } from './pictures'

const TOOLS = [
  'Filters', 'Beauty', 'Fun AI', 'Stickers', 'Effects', 'AI', 'Crop', 'Draw',
  'Quotes', 'Splash', 'Mirror', 'Date', 'Adjust', 'Color', 'Score', 'Resize', 'Frames', 'Layers', 'Templates',
]

test('every tool opens on a phone', async ({ page }) => {
  await openPhoto(page, testPhoto())
  for (const tool of TOOLS) {
    await test.step(tool, async () => {
      await openMobileTool(page, tool)
      const panel = page.locator('.overscroll-contain')
      await expect(panel).toBeInViewport()
      await expect(panel.getByRole('button').nth(1), 'the panel has controls').toBeVisible()
      await closeMobileTool(page)
      await expect(panel).toBeHidden()
    })
  }
})

test('a slider and export work by touch', async ({ page }) => {
  await openPhoto(page, testPhoto())
  const before = await previewPicture(page)
  await openMobileTool(page, 'Adjust')
  const control = slider(page, 'Brightness')
  await control.scrollIntoViewIfNeeded()
  const box = await control.boundingBox()
  if (!box) throw new Error('The slider is not on screen')
  await page.touchscreen.tap(box.x + box.width * 0.7, box.y + box.height / 2)
  await expect(undoButton(page)).toBeEnabled()
  await closeMobileTool(page)

  const shown = await previewPicture(page)
  expect(brightness(shown, 0.2, 0.2)).toBeGreaterThan(brightness(before, 0.2, 0.2) + 10)
  const file = await exportPhoto(page)
  expect([file.width, file.height]).toEqual([1200, 800])
  expectSameLook(file, shown)
})

test('a tap with the heal tool picks the source and nothing else', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await openMobileTool(page, 'Draw')
  await page.getByRole('button', { name: /heal/i }).tap()
  await closeMobileTool(page)
  const { x, y } = await pointOnPreview(page, 0.9, 0.25)
  await page.touchscreen.tap(x, y)
  // The browser may send mouse events for the same tap a little later
  await page.waitForTimeout(500)
  await expect(undoButton(page)).toBeDisabled()
})

test('fixing a photo fits on a phone, and the line between before and after follows a finger', async ({ page }) => {
  await fixPhotos(page, [darkPhoto(), darkPhoto()])
  for (const name of [/^save$/i, /filters and more/i, 'Noise']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
  const photo = page.getByAltText('Edited')
  await expect(photo).toBeInViewport({ ratio: 1 })
  const box = (await photo.boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.2, box.y + box.height / 2)
  await expect.poll(async () => Number(await page.getByRole('slider').inputValue())).toBeLessThan(30)
})

test('the first tools fit on a phone', async ({ page }) => {
  await page.goto('/')
  await openSimply(page, testPhoto())
  await page.getByRole('button', { name: 'Vivid', exact: true }).tap()
  await page.getByRole('button', { name: 'Adjust', exact: true }).tap()
  await page.getByRole('button', { name: 'Shadows', exact: true }).tap()
  await expect(slider(page, 'Shadows')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: /^more tools$/i })).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
