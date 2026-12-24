import { test as base, expect, type Download, type Locator, type Page } from '@playwright/test'
import type { PhotoFile } from './photos'
import { decode, decodeDownload, type Picture } from './pictures'

/** Every selector the tests use is in this file, and tolerates small changes in wording. */

export { expect }

interface Fixtures {
  /** Problems the page reported. The test fails if any are left at the end. */
  problems: string[]
}

/** Tests run without the AI models, so the face model can't load. The app carries on without it. */
const MODEL_BLOCKED = /^\[FaceMesh\] Model failed to load/

/** Browsers report a request we blocked as an error, naming the other site in the message or as its location */
function isBlockedRequest(text: string, url: string): boolean {
  const names = [url, ...text.match(/https?:\/\/[^\s'")]+/g) ?? []].filter((name) => name.startsWith('http'))
  return names.some((name) => new URL(name).hostname !== 'localhost')
}

export const test = base.extend<Fixtures>({
  problems: [async ({ context }, use) => {
    const problems: string[] = []
    context.on('weberror', (e) => problems.push(`Page error: ${e.error().stack ?? e.error().message}`))
    context.on('console', (message) => {
      if (message.type() !== 'error' || MODEL_BLOCKED.test(message.text())) return
      if (!isBlockedRequest(message.text(), message.location().url)) problems.push(`Console error: ${message.text()}`)
    })
    // Only other sites: Safari's engine also asks about blob: addresses, which hold the photo and have no host name
    await context.route((url) => /^(https?|wss?):$/.test(url.protocol) && url.hostname !== 'localhost', (route) => route.abort())
    // Vercel adds these scripts when it hosts the app
    await context.route('**/_vercel/**', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
    await use(problems)
    expect(problems).toEqual([])
  }, { auto: true }],
})

/** The app may present a choice as a button, a radio or a tab */
function choice(scope: Page | Locator, name: string | RegExp): Locator {
  const options = { name, exact: true }
  return scope.getByRole('button', options)
    .or(scope.getByRole('radio', options))
    .or(scope.getByRole('tab', options))
    .first()
}

export const preview = (page: Page): Locator => page.locator('canvas.shadow-2xl')
export const undoButton = (page: Page): Locator => page.getByRole('button', { name: /^undo/i })
export const restoreButton = (page: Page): Locator => page.getByRole('button', { name: /^restore/i })
/** On the start screen only */
export const collageButton = (page: Page): Locator => page.getByRole('button', { name: /collage/i })
export const updateButton = (page: Page): Locator => page.getByRole('button', { name: /update now/i })
export const addTextButton = (page: Page): Locator => page.getByRole('button', { name: /add text/i }).first()

export function slider(page: Page, name: string): Locator {
  return page.getByRole('slider', { name, exact: true })
    .or(page.getByText(name, { exact: true }).filter({ visible: true }).locator('xpath=following::input[@type="range"][1]'))
    .first()
}

/** Desktop: opens a section of the tools that starts closed, with the link above them */
export async function openSection(page: Page, name: string): Promise<void> {
  await page.getByRole('toolbar', { name: /jump to tools/i }).getByRole('button', { name, exact: true }).click()
}

export async function openPhoto(page: Page, photo: PhotoFile): Promise<void> {
  await page.goto('/')
  await choosePhoto(page, photo)
}

export async function choosePhoto(page: Page, photo: PhotoFile): Promise<void> {
  await openSimply(page, photo)
  await showAllTools(page)
}

/** Opens a photo and leaves the few tools it starts with */
export async function openSimply(page: Page, photo: PhotoFile): Promise<void> {
  await page.getByLabel(/filters, light and crop/i).setInputFiles(photo)
  // The first photo also loads the editor, which is slow on a busy machine
  await expect(preview(page)).toBeVisible({ timeout: 25_000 })
  // Set when the photo is drawn; until then the canvas is empty and has another size
  await expect(preview(page)).toHaveAttribute('data-enlarged')
}

export const allToolsButton = (page: Page): Locator => page.getByRole('button', { name: /^more tools$/i })

export async function showAllTools(page: Page): Promise<void> {
  await allToolsButton(page).click()
  await expect(allToolsButton(page)).toBeHidden()
}

export async function restoreProject(page: Page): Promise<void> {
  await restoreButton(page).click()
  await expect(preview(page)).toBeVisible()
  await showAllTools(page)
}

/** What the person sees, once it has stopped changing */
export async function previewPicture(page: Page): Promise<Picture> {
  // Chromium doesn't smooth the rounded corners the same way every time, and the pictures have to be identical
  const take = (): Promise<Buffer> => preview(page).screenshot({ style: 'canvas.shadow-2xl { border-radius: 0 !important }' })
  let last = await take()
  await expect(async () => {
    await page.waitForTimeout(100)
    const next = await take()
    const same = next.equals(last)
    last = next
    expect(same, 'the preview keeps changing').toBe(true)
  }).toPass({ intervals: [0], timeout: 15_000 })
  return decode(page, last, 'image/png')
}

/** Screen position of a point given in fractions of the preview */
export async function pointOnPreview(page: Page, fx: number, fy: number): Promise<{ x: number; y: number }> {
  const box = await preview(page).boundingBox()
  if (!box) throw new Error('The preview is not on screen')
  return { x: box.x + fx * box.width, y: box.y + fy * box.height }
}

export async function clickPreview(page: Page, fx: number, fy: number): Promise<void> {
  const { x, y } = await pointOnPreview(page, fx, fy)
  await page.mouse.click(x, y)
}

export async function dragOnPreview(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const start = await pointOnPreview(page, ...from)
  const end = await pointOnPreview(page, ...to)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 12 })
  await page.mouse.up()
}

export async function pickCrop(page: Page, name: string): Promise<void> {
  await choice(page.locator('aside'), name).click()
}

export async function rotateRight(page: Page): Promise<void> {
  await page.getByRole('button', { name: /↻|rotate (right|clockwise)/i }).first().click()
}

export async function startNew(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^new( image| photo)?$/i }).click()
}

export async function discardProject(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^discard/i }).click()
}

export async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByText(/^saved$/i)).toBeVisible()
}

export async function openExport(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: /^export/i }).click()
  const dialog = page.getByRole('dialog')
    .or(page.locator('div.fixed', { has: page.getByRole('heading', { name: /^export/i }) }))
    .first()
  await dialog.getByLabel(/watermark/i).first().uncheck()
  return dialog
}

export const downloadButton = (dialog: Locator): Locator => dialog.getByRole('button', { name: /^download/i })

export interface ExportChoices {
  size?: string
  format?: string
}

export async function exportPhoto(page: Page, { size, format }: ExportChoices = {}): Promise<Picture> {
  const dialog = await openExport(page)
  if (size) await choice(dialog, size).click()
  if (format) await choice(dialog, format).click()
  const downloading = page.waitForEvent('download')
  await downloadButton(dialog).click()
  const picture = await decodeDownload(page, await downloading)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  return picture
}

/** Opens the batch screen from the editor and runs the current edits on `photos` */
export async function runBatch(page: Page, photos: PhotoFile[]): Promise<Picture[]> {
  await page.getByRole('button', { name: /^(batch|edit multiple)/i }).click()
  await page.locator('input[type=file][multiple]').setInputFiles(photos)
  await page.getByRole('button', { name: /^apply/i }).click()
  const downloads: Promise<Picture>[] = []
  page.on('download', (download) => downloads.push(decodeDownload(page, download)))
  await page.getByRole('button', { name: /^download all/i }).click()
  await expect.poll(() => downloads.length).toBe(photos.length)
  return Promise.all(downloads)
}

export async function removeBackground(page: Page): Promise<void> {
  await page.getByRole('button', { name: /remove background/i }).click()
}

/** Mobile: opens a tool from the bottom bar, or from its "More" sheet */
export async function openMobileTool(page: Page, name: string): Promise<void> {
  const tool = page.getByRole('button', { name: new RegExp(`${name}$`, 'i') })
    .or(page.getByRole('tab', { name: new RegExp(`${name}$`, 'i') }))
    .last()
  if (!await tool.isVisible()) await page.getByRole('button', { name: /more$/i }).last().tap()
  await tool.tap()
}

export async function closeMobileTool(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(done|close)$/i }).first().tap()
}

/** From the start screen: a collage of one photo, opened in the editor */
export async function makeCollage(page: Page, photo: PhotoFile): Promise<void> {
  await collageButton(page).click()
  const choosing = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /^add photo 1$/i }).click()
  await (await choosing).setFiles(photo)
  await page.getByRole('button', { name: /^create collage$/i }).click()
  await expect(preview(page)).toBeVisible()
  await showAllTools(page)
}

/** Picks the Remove tool with a brush big enough for the blemish in `testPhoto` */
export async function pickRemoveTool(page: Page): Promise<void> {
  await page.getByLabel('Drawing tools').getByRole('button', { name: /remove/i }).click()
  await page.locator('canvas.shadow-2xl').hover()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  for (let i = 0; i < 9; i++) await page.keyboard.press(']')
}

/** Holds back a script of the app, so that its work takes until the returned function is called */
export async function holdBack(page: Page, script: string): Promise<() => void> {
  let release = (): void => undefined
  const released = new Promise<void>((resolve) => { release = resolve })
  await page.route(`**/${script}*`, async (route) => {
    await released
    await route.continue()
  })
  return release
}

/** Shows "Fix my photo" with these photos, once all are done. Selects the first one. */
export async function fixPhotos(page: Page, photos: PhotoFile[]): Promise<void> {
  await page.goto('/')
  await page.getByLabel(/choose photos to fix/i).setInputFiles(photos)
  if (photos.length > 1) await page.getByRole('list', { name: /your photos/i }).getByRole('button').first().click()
  await expect(page.getByRole('button', { name: /^save$/i })).toBeEnabled({ timeout: 25_000 })
}

export const fixButton = (page: Page, name: string): Locator => page.getByRole('group', { name: /what to fix/i }).getByRole('button', { name })
export const editorButton = (page: Page): Locator => page.getByRole('button', { name: /filters and more/i })

export async function saveFixed(page: Page, button: RegExp, count = 1): Promise<{ name: string; picture: Picture }[]> {
  const downloads: Download[] = []
  const collect = (download: Download): void => { downloads.push(download) }
  page.on('download', collect)
  await page.getByRole('button', { name: button }).click({ timeout: 25_000 })
  await expect.poll(() => downloads.length).toBe(count)
  page.off('download', collect)
  return Promise.all(downloads.map(async (d) => ({ name: d.suggestedFilename(), picture: await decodeDownload(page, d) })))
}
