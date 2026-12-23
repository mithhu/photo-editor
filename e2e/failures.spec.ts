import type { Page } from '@playwright/test'
import { downloadButton, expect, exportPhoto, openExport, openPhoto, previewPicture, removeBackground, slider, test } from './app'
import { RED, testPhoto } from './photos'
import { colorAt, expectSameLook } from './pictures'

interface GpuWindow extends Window {
  loseGpu: (forGood: boolean) => void
}

/** Lets a test take the graphics card away, as a sleeping laptop or a driver crash does */
async function controlGpu(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const contexts: WebGLRenderingContext[] = []
    let gone = false
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      const isWebGL = type.startsWith('webgl')
      if (isWebGL && gone) return null
      const context: unknown = Reflect.apply(original, this, [type, options])
      if (isWebGL && context) contexts.push(context as WebGLRenderingContext)
      return context
    } as typeof original
    const target = window as unknown as GpuWindow
    target.loseGpu = (forGood) => {
      gone = forGood
      for (const context of contexts) context.getExtension('WEBGL_lose_context')?.loseContext()
    }
  })
}

const loseGpu = (page: Page, forGood: boolean): Promise<void> =>
  page.evaluate((value) => (window as unknown as GpuWindow).loseGpu(value), forGood)

test('an export after the graphics card resets still has the photo and its edits', async ({ page }) => {
  await controlGpu(page)
  await openPhoto(page, testPhoto())
  await slider(page, 'Brightness').fill('1.3')
  const shown = await previewPicture(page)
  await loseGpu(page, false)

  const file = await exportPhoto(page)
  expect(colorAt(file, 0.2, 0.2)[0]).toBeGreaterThan(RED[0] + 20)
  expectSameLook(file, shown)
})

test('a photo larger than the graphics card can take is exported at full size', async ({ page }) => {
  await page.addInitScript(() => {
    const real = Object.getOwnPropertyDescriptor(WebGLRenderingContext.prototype, 'drawingBufferWidth')!
    Object.defineProperty(WebGLRenderingContext.prototype, 'drawingBufferWidth', {
      get(this: WebGLRenderingContext) { return Math.min(1100, real.get!.call(this) as number) },
    })
  })
  await openPhoto(page, testPhoto())
  await slider(page, 'Brightness').fill('1.3')
  await slider(page, 'Vignette').fill('0.8')
  const shown = await previewPicture(page)

  const file = await exportPhoto(page)
  expect([file.width, file.height]).toEqual([1200, 800])
  expectSameLook(file, shown)
})

test('without a graphics card, export explains the problem instead of saving a wrong file', async ({ page, problems }) => {
  await controlGpu(page)
  await openPhoto(page, testPhoto())
  await slider(page, 'Brightness').fill('1.3')
  await previewPicture(page)
  await loseGpu(page, true)

  const dialog = await openExport(page)
  await expect(dialog.getByRole('alert').first()).toContainText(/could not|couldn.t|can.t/i)
  await expect(downloadButton(dialog)).toBeDisabled()
  // The reason is also logged for bug reports
  expect(problems.splice(0).join('\n')).toContain('Could not prepare the photo')
})

test('a failed model download shows a readable message and keeps the photo', async ({ page }) => {
  await openPhoto(page, testPhoto())
  const before = await previewPicture(page)
  await removeBackground(page)
  await expect(page.getByText(/failed|could not|couldn.t|internet|connection/i).first()).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: /remove background/i })).toBeEnabled()
  expectSameLook(await previewPicture(page), before, 1)
})
