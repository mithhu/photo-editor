import type { Page } from '@playwright/test'
import { editorButton, expect, fixButton, fixPhotos, previewPicture, saveFixed, test } from './app'
import { darkPhoto, plainPhoto, scenePhoto } from './photos'
import { brightness, grain, type Picture } from './pictures'

const DAMAGED = { name: 'damaged.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') }

/** Brightness of the upper middle, which is about 49 in the dark photo */
const middle = (picture: Picture): number => brightness(picture, 0.5, 0.25, Math.round(picture.width / 20))

const isOn = (page: Page, name: string): Promise<string | null> => fixButton(page, name).getAttribute('aria-pressed')

test('a dark, grainy photo becomes brighter and cleaner, at full size', async ({ page }) => {
  await fixPhotos(page, [darkPhoto()])
  expect([await isOn(page, 'Light'), await isOn(page, 'Noise')]).toEqual(['true', 'true'])
  const [fixed] = await saveFixed(page, /^save$/i)
  expect(fixed.name).toBe('fixed-dark.jpg')
  expect([fixed.picture.width, fixed.picture.height]).toEqual([900, 600])
  expect(middle(fixed.picture)).toBeGreaterThan(65)

  await fixButton(page, 'Noise').click()
  await expect(page.getByText('Fixing...')).toBeHidden()
  const [grainy] = await saveFixed(page, /^save$/i)
  expect(grain(grainy.picture)).toBeGreaterThan(grain(fixed.picture) * 1.5)
})

test('the editor goes on where the fix ended', async ({ page }) => {
  await fixPhotos(page, [darkPhoto()])
  const [fixed] = await saveFixed(page, /^save$/i)
  await editorButton(page).click()
  const shown = await previewPicture(page)
  expect(Math.abs(middle(shown) - middle(fixed.picture))).toBeLessThan(4)
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect.poll(async () => middle(await previewPicture(page))).toBeLessThan(middle(shown) - 15)
})

test('a good photo is left as it is', async ({ page }) => {
  await fixPhotos(page, [scenePhoto()])
  await expect(page.getByText(/so nothing was changed/i)).toBeVisible()
})

test('many photos at once, and one bad file does not stop the others', async ({ page }) => {
  await fixPhotos(page, [darkPhoto(), DAMAGED, darkPhoto(), plainPhoto('red.png', 300, 200, [90, 30, 30, 255])])
  const saved = await saveFixed(page, /^save all 3$/i, 3)
  // WebKit on Linux saves the space as an underscore
  expect(saved.map(({ name }) => name.replace('_(', ' (')).sort()).toEqual(['fixed-dark (2).jpg', 'fixed-dark.jpg', 'fixed-red.jpg'])
  await page.getByRole('button', { name: /damaged\.jpg, could not be fixed/i }).click()
  await expect(page.getByRole('alert').filter({ hasText: /can’t be opened/i })).toBeVisible()
})

test('works without the Rust engine', async ({ page, problems }) => {
  await page.route('**/photosai-*.wasm', (route) => route.abort())
  await fixPhotos(page, [darkPhoto()])
  const [fixed] = await saveFixed(page, /^save$/i)
  expect(middle(fixed.picture)).toBeGreaterThan(65)
  // The browser logs the request that this test stopped
  expect(problems.splice(0).filter((problem) => !/failed to load resource|access control|photosai-/i.test(problem))).toEqual([])
})

test('the speed page compares both versions', async ({ page }) => {
  await page.goto('/#speed')
  await page.getByLabel(/use my own photo/i).setInputFiles(darkPhoto())
  await expect(page.getByRole('button', { name: /run again/i })).toBeVisible({ timeout: 40_000 })
  for (const name of ['Noise reduction', 'Object removal', 'Imported colour looks']) {
    await expect(page.getByRole('region', { name }).getByText(/same picture/i)).toBeVisible()
  }
  await page.getByRole('link', { name: /back to photosai/i }).click()
  await expect(page.getByRole('heading', { name: 'PhotosAI' })).toBeVisible()
})
