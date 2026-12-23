import { expect, exportPhoto, openPhoto, pickCrop, previewPicture, rotateRight, slider, test } from './app'
import { BLUE, CIRCLE_DIAMETER, GREEN, RED, SAND, testPhoto, transparentPhoto, WHITE } from './photos'
import { centreShapeSize, colorAt, expectColor, expectSameLook } from './pictures'

test('Original export has the photo\'s own size and looks like the preview', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await slider(page, 'Brightness').fill('1.3')
  await slider(page, 'Contrast').fill('1.2')
  const shown = await previewPicture(page)
  const file = await exportPhoto(page)

  expect([file.width, file.height]).toEqual([1200, 800])
  expect(colorAt(file, 0.2, 0.2)[0], 'the edit is in the file').toBeGreaterThan(RED[0] + 20)
  expectSameLook(file, shown)
})

test('IG Square crops the photo instead of squeezing it', async ({ page }) => {
  await openPhoto(page, testPhoto())
  const file = await exportPhoto(page, { size: 'IG Square' })

  expect([file.width, file.height]).toEqual([1080, 1080])
  const circle = centreShapeSize(file)
  const expected = CIRCLE_DIAMETER * 1080 / 800
  expect(Math.abs(circle.width - expected)).toBeLessThanOrEqual(3)
  expect(Math.abs(circle.height - expected)).toBeLessThanOrEqual(3)
})

test('see-through areas are kept in a PNG and turn white in a JPEG', async ({ page }) => {
  await openPhoto(page, transparentPhoto())

  const png = await exportPhoto(page, { format: 'PNG' })
  expect(colorAt(png, 0.2, 0.5)[3]).toBe(0)
  expectColor(png, 0.8, 0.5, RED)

  const jpeg = await exportPhoto(page, { format: 'JPEG' })
  expect([jpeg.width, jpeg.height]).toEqual([600, 400])
  expectColor(jpeg, 0.2, 0.5, WHITE)
  expectColor(jpeg, 0.8, 0.5, RED, 6)
})

test('crop and rotate give the right size and direction', async ({ page }) => {
  await openPhoto(page, testPhoto())
  await pickCrop(page, '1:1')
  const square = await exportPhoto(page)
  expect([square.width, square.height]).toEqual([800, 800])

  await pickCrop(page, '16:9')
  const wide = await exportPhoto(page)
  expect([wide.width, wide.height]).toEqual([1200, 675])

  await pickCrop(page, 'Original')
  await rotateRight(page)
  const rotated = await exportPhoto(page)
  expect([rotated.width, rotated.height]).toEqual([800, 1200])
  expectColor(rotated, 0.8, 0.1, RED)
  expectColor(rotated, 0.8, 0.9, GREEN)
  expectColor(rotated, 0.2, 0.1, BLUE)
  expectColor(rotated, 0.2, 0.9, SAND)
})
