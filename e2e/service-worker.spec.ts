import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { choosePhoto, expect, preview, test, updateButton } from './app'
import { plainPhoto, RED } from './photos'

test.use({ serviceWorkers: 'allow' })

/** Marks this load of the page, so a reload can be noticed */
const mark = (page: Page): Promise<void> => page.evaluate(() => { document.documentElement.dataset.loaded = 'once' })
const isMarked = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.dataset.loaded === 'once')
const isControlled = (page: Page): Promise<boolean> => page.evaluate(() => navigator.serviceWorker.controller !== null)

test('the first visit does not reload; an update waits for Update Now', async ({ page, context }) => {
  let version = 1
  const worker = await readFile('dist/sw.js', 'utf8')
  await context.route('**/sw.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: `${worker}\n// version ${version}` }))

  await page.goto('/')
  await mark(page)
  await expect.poll(() => isControlled(page)).toBe(true)
  await choosePhoto(page, plainPhoto('red.png', 300, 200, RED))
  expect(await isMarked(page), 'the first visit was not reloaded').toBe(true)

  version = 2
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update() })
  await expect(updateButton(page)).toBeVisible()
  await expect(preview(page)).toBeVisible()
  expect(await isMarked(page), 'the update did not interrupt').toBe(true)

  await updateButton(page).click()
  await expect.poll(() => isMarked(page).catch(() => true)).toBe(false)
  await expect(updateButton(page)).toBeHidden()
})
