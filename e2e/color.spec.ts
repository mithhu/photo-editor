import type { Page } from '@playwright/test'
import { exportPhoto, expect, openPhoto, openSection, previewPicture, slider, test, undoButton } from './app'
import { BLUE, GREEN, makePhoto, RED, SAND, testPhoto, type PhotoFile } from './photos'
import { colorAt, expectColor, expectSameLook, type Picture } from './pictures'

const AT = { red: [0.2, 0.2], green: [0.65, 0.2], blue: [0.2, 0.8], sand: [0.8, 0.8] } as const
const color = (picture: Picture, name: keyof typeof AT): number[] => colorAt(picture, AT[name][0], AT[name][1])

/** Three grey bands: dark, middle and bright */
function greyPhoto(): PhotoFile {
  return makePhoto('greys.png', 600, 400, (x) => {
    const v = [45, 128, 215][Math.min(2, Math.floor(x / 200))]
    return [v, v, v, 255]
  })
}
const greys = async (page: Page): Promise<number[]> => {
  const picture = await previewPicture(page)
  return [0.17, 0.5, 0.83].map((x) => colorAt(picture, x, 0.5)[0])
}

test('Shadows, Highlights and Exposure each move their own tones', async ({ page }) => {
  await openPhoto(page, greyPhoto())
  const [dark, middle, bright] = await greys(page)

  await slider(page, 'Shadows').fill('1.5')
  const lifted = await greys(page)
  expect(lifted[0]).toBeGreaterThan(dark + 25)
  expect(Math.abs(lifted[2] - bright)).toBeLessThan(5)
  await slider(page, 'Shadows').fill('1')

  await slider(page, 'Highlights').fill('0.5')
  const recovered = await greys(page)
  expect(recovered[2]).toBeLessThan(bright - 20)
  expect(Math.abs(recovered[0] - dark)).toBeLessThan(5)
  await slider(page, 'Highlights').fill('1')

  await slider(page, 'Exposure').fill('1.3')
  const exposed = await greys(page)
  expect(exposed[0]).toBeGreaterThan(dark + 8)
  expect(exposed[1]).toBeGreaterThan(middle + 25)
  expect(exposed[2]).toBeGreaterThan(bright)
  expect(exposed[2]).toBeLessThan(255)
})

test('an HSL slider changes its own colour only, in the preview and the file', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await openSection(page, 'Color')
  await page.getByRole('group', { name: 'Color to change' }).getByRole('button', { name: 'blue' }).click()
  await slider(page, 'blue saturation').fill('-1')
  const shown = await previewPicture(page)
  const [r, g, b] = color(shown, 'blue')
  expect(Math.max(r, g, b) - Math.min(r, g, b), 'blue is close to grey').toBeLessThan(40)
  expectColor(shown, ...AT.red, RED)
  expectColor(shown, ...AT.green, GREEN)
  expectColor(shown, ...AT.sand, SAND)
  expectSameLook(await exportPhoto(page), shown)

  await slider(page, 'blue saturation').fill('0')
  await slider(page, 'blue hue').fill('1')
  const shifted = await previewPicture(page)
  const [red, green] = color(shifted, 'blue')
  expect(BLUE[0]).toBeLessThan(BLUE[1])
  expect(red, 'blue turned towards purple').toBeGreaterThan(green + 10)
  expectColor(shifted, ...AT.red, RED)
})

test('Warmth and Tint go the right way', async ({ page }) => {
  await openPhoto(page, greyPhoto())
  await slider(page, 'Warmth').fill('1')
  const warm = colorAt(await previewPicture(page), 0.5, 0.5)
  expect(warm[0]).toBeGreaterThan(warm[2] + 40)
  await slider(page, 'Warmth').fill('0')
  await slider(page, 'Tint').fill('-1')
  const pink = colorAt(await previewPicture(page), 0.5, 0.5)
  expect(pink[1]).toBeLessThan(pink[0] - 20)
})

test('colour edits still work after a curve was used and undone', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await page.getByRole('button', { name: 'Point 1 of 2' }).press('Shift+ArrowUp')
  expect(color(await previewPicture(page), 'red')[1]).toBeGreaterThan(RED[1] + 8)
  await undoButton(page).click()
  await slider(page, 'Saturation').first().fill('0')
  const [r, g, b] = color(await previewPicture(page), 'red')
  expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(3)
})

test('Enhance brightens a dark photo, and a second press changes nothing', async ({ page }) => {
  await openPhoto(page, makePhoto('dark.png', 600, 400, (x) => {
    const v = 10 + Math.floor(x / 10)
    return [v, v, v, 255]
  }))
  const before = colorAt(await previewPicture(page), 0.5, 0.5)[0]
  const exposure = slider(page, 'Exposure')
  const enhance = page.getByRole('button', { name: /enhance/i }).first()
  await enhance.click()
  await expect.poll(() => exposure.inputValue().then(Number)).toBeGreaterThan(1.1)
  const once = await previewPicture(page)
  expect(colorAt(once, 0.5, 0.5)[0]).toBeGreaterThan(before + 10)
  await enhance.click()
  expectSameLook(await previewPicture(page), once, 1)

  // Advice is about the photo itself, so it stays the same too
  await page.getByRole('button', { name: 'Analyze Exposure' }).first().click()
  await page.getByRole('group', { name: 'Exposure suggestions' }).getByRole('button', { name: 'Brighten' }).click()
  await expect.poll(() => exposure.inputValue().then(Number)).toBeGreaterThan(1.1)
})
