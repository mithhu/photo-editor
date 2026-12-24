import type { BrowserContext, Page } from '@playwright/test'
import { test as base, choosePhoto, expect, expectSaved, exportPhoto, openExport, preview, removeBackground, restoreButton, restoreProject, slider, updateButton } from './app'
import { Host } from './deploys'
import { darkPhoto, BLUE, plainPhoto, RED } from './photos'
import { colorAt } from './pictures'

interface Fixtures {
  host: Host
  url: string
}

const test = base.extend<Fixtures>({
  host: async ({ context }, use) => {
    await context.addInitScript(() => { if (location.protocol === 'http:') localStorage.setItem('photosai-tour-completed', 'true') })
    const host = new Host()
    await use(host)
    await host.stop()
  },
  url: async ({ host }, use) => use(await host.start()),
})

test.use({ serviceWorkers: 'allow' })

/** Marks this load of the page, so a reload can be noticed */
const mark = (page: Page): Promise<void> => page.evaluate(() => { document.documentElement.dataset.loaded = 'once' })
const isMarked = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.dataset.loaded === 'once')

async function visit(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await mark(page)
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
}

const checkForUpdate = (page: Page): Promise<void> =>
  page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update() })

const appCaches = (page: Page): Promise<number> =>
  page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith('photosai-app-')).length)

async function goOffline(context: BrowserContext, host: Host): Promise<void> {
  await context.setOffline(true)
  await host.stop()
}

test('after one visit, the app opens, edits and exports without a connection', async ({ page, context, host, url, problems }) => {
  await visit(page, url)
  expect(await isMarked(page), 'the first visit was not reloaded').toBe(true)
  await goOffline(context, host)

  await page.goto(url)
  const warnings: string[] = []
  page.on('console', (message) => { if (message.text().startsWith('[Engine]')) warnings.push(message.text()) })
  await page.getByLabel(/choose photos to fix/i).setInputFiles(darkPhoto())
  await expect(page.getByRole('button', { name: /^save$/i })).toBeEnabled({ timeout: 25_000 })
  expect(warnings, 'the Rust engine is there too').toEqual([])
  await page.getByRole('button', { name: /back/i }).click()

  await choosePhoto(page, plainPhoto('red.png', 300, 200, RED))
  await slider(page, 'Brightness').fill('1.3')
  const file = await exportPhoto(page)
  expect([file.width, file.height]).toEqual([300, 200])
  expect(colorAt(file, 0.5, 0.5)[0]).toBeGreaterThan(RED[0] + 20)

  await removeBackground(page)
  await expect(page.getByRole('alert').filter({ hasText: /internet connection the first time/i })).toBeVisible()
  // The browser also logs each request that could not be made
  problems.splice(0, problems.length, ...problems.filter((problem) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED/.test(problem)))
})

test('an update reloads only the tab that asks for it, and no tab loses anything', async ({ page, context, host, url }) => {
  await visit(page, url)
  await choosePhoto(page, plainPhoto('red.png', 300, 200, RED))
  const other = await context.newPage()
  await visit(other, url)
  await choosePhoto(other, plainPhoto('blue.png', 300, 200, BLUE))

  host.deploy()
  await checkForUpdate(page)
  await expect(updateButton(page)).toBeVisible()
  await expect(updateButton(other)).toBeVisible()
  await expect(preview(page)).toBeVisible()
  expect(await isMarked(page), 'the update did not interrupt').toBe(true)

  // An edit that has not been saved yet is saved first
  await slider(page, 'Brightness').fill('1.4')
  await updateButton(page).click()
  await expect.poll(() => isMarked(page).catch(() => true)).toBe(false)
  await restoreProject(page)
  await expect(slider(page, 'Brightness')).toHaveValue('1.4')
  await expect(updateButton(page)).toBeHidden()

  // The other tab goes on, with parts of its own version that it had not loaded before
  expect(await isMarked(other), 'the other tab was left alone').toBe(true)
  await openExport(other)
  await other.keyboard.press('Escape')
  await slider(other, 'Brightness').fill('1.2')
  await expectSaved(other)
  expect(await appCaches(page)).toBe(2)

  await other.close()
  const third = await context.newPage()
  await third.goto(url)
  await restoreProject(third)
  await expect(slider(third, 'Brightness')).toHaveValue('1.2')
  await expect.poll(() => appCaches(third), 'files of the old version are gone with its last tab').toBe(1)
})

test('an update asks first when the work can\'t be saved', async ({ page, host, url }) => {
  await visit(page, url)
  await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('Full', 'QuotaExceededError') } })
  await choosePhoto(page, plainPhoto('red.png', 300, 200, RED))
  await expect(page.getByRole('alert').filter({ hasText: /not saved/i })).toBeVisible()

  host.deploy()
  await checkForUpdate(page)
  const questions: string[] = []
  let answer = false
  page.on('dialog', (dialog) => {
    questions.push(dialog.type())
    void (answer ? dialog.accept() : dialog.dismiss())
  })
  await updateButton(page).click()
  await expect.poll(() => questions).toEqual(['confirm'])
  await expect(updateButton(page)).toBeEnabled()
  expect(await isMarked(page), 'still the same page').toBe(true)

  answer = true
  await updateButton(page).click()
  await expect.poll(() => isMarked(page).catch(() => true)).toBe(false)
  expect(questions, 'asked once, not again by the browser').toEqual(['confirm', 'confirm'])
  await expect(restoreButton(page)).toBeHidden()
})
