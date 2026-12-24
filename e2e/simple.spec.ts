import { allToolsButton, expect, exportPhoto, openSimply, preview, previewPicture, showAllTools, slider, test, undoButton } from './app'
import { plainPhoto, type Rgba } from './photos'
import { colorAt, colorDistance } from './pictures'

const SKIN: Rgba = [224, 176, 144, 255]
/** What Apple Photos makes of it */
const VIVID_SKIN = [237, 187, 149, 255]

test('a photo opens with a few tools, and Vivid gives the colours of Apple Photos', async ({ page }) => {
  await page.goto('/')
  await openSimply(page, plainPhoto('skin.png', 300, 200, SKIN))
  await expect(page.getByRole('button', { name: /^(adjust|filters|crop)$/i })).toHaveCount(3)

  await page.getByRole('button', { name: 'Vivid', exact: true }).click()
  await previewPicture(page)
  const strong = colorAt(await exportPhoto(page), 0.5, 0.5)
  expect(colorDistance(strong, VIVID_SKIN)).toBeLessThan(4)

  await slider(page, 'Strength').fill('50')
  await previewPicture(page)
  const half = colorAt(await exportPhoto(page), 0.5, 0.5)
  expect(half[0]).toBeGreaterThan(SKIN[0] + 2)
  expect(half[0]).toBeLessThan(strong[0] - 2)
})

test('simple edits carry over to all tools and back', async ({ page }) => {
  await page.goto('/')
  await openSimply(page, plainPhoto('skin.png', 300, 200, SKIN))
  await page.getByRole('button', { name: 'Adjust', exact: true }).click()
  await slider(page, 'Contrast').fill('40')
  await expect(undoButton(page)).toBeEnabled()

  await showAllTools(page)
  await expect(slider(page, 'Contrast')).toHaveValue('1.2')
  await page.getByRole('button', { name: /fewer tools/i }).click()
  await expect(allToolsButton(page)).toBeVisible()
  await page.getByRole('button', { name: 'Adjust', exact: true }).click()
  await expect(slider(page, 'Contrast')).toHaveValue('40')
})

test('the photo stays on screen while the other tools download', async ({ page }) => {
  let download = (): void => undefined
  const waiting = new Promise<void>((resolve) => { download = resolve })
  await page.route('**/EditorSidebar-*.js', async (route) => {
    await waiting
    await route.continue()
  })
  await page.goto('/')
  await openSimply(page, plainPhoto('skin.png', 300, 200, SKIN))
  const box = await preview(page).boundingBox()
  await allToolsButton(page).click()
  await expect(allToolsButton(page)).toBeHidden()
  await expect(preview(page)).toBeVisible()
  expect(await preview(page).boundingBox()).toEqual(box)
  download()
  await expect(slider(page, 'Brightness')).toBeVisible()
})
