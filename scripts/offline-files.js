/**
 * Vite plugin: after a build, tells dist/sw.js which files the app needs to work offline.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const PLACEHOLDER = /const APP = \{.*\}/
/** From public/. The rest is only fetched by the system or by other sites. */
const PUBLIC_FILES = ['favicon.svg', 'manifest.json', 'icon-192.png']
/** The app without the AI engines is about 1.1 MB. Much more means an engine slipped in. */
const MAX_BYTES = 2_000_000

/**
 * `onUse` recognises files under assets/ that are too big to fetch in advance. They
 * are stored when first used. `models` are the addresses of the AI models.
 */
export function offlineFiles({ onUse, models }) {
  let outDir = 'dist'
  let script = ''
  return {
    name: 'offline-files',
    apply: 'build',
    configResolved(config) { outDir = path.resolve(config.root, config.build.outDir) },
    generateBundle(_, bundle) {
      const main = Object.values(bundle).find((file) => file.type === 'chunk' && file.isEntry)
      script = `/${main.fileName}`
    },
    // By now public/ has been copied as well
    closeBundle() {
      if (!script) return
      const read = (name) => readFileSync(path.join(outDir, name))
      const assets = readdirSync(path.join(outDir, 'assets')).map((name) => `assets/${name}`)
      const later = assets.filter((name) => onUse.test(name))
      const files = [...assets.filter((name) => !onUse.test(name)), ...PUBLIC_FILES]
      const bytes = files.reduce((total, name) => total + read(name).length, 0)
      if (bytes > MAX_BYTES) {
        throw new Error(`The files for offline use take ${bytes} bytes. Leave big ones out, see scripts/offline-files.js.`)
      }

      const hash = createHash('sha256')
      for (const name of ['index.html', ...files, ...later]) hash.update(name).update(read(name))
      const app = {
        version: hash.digest('hex').slice(0, 12),
        script,
        files: files.map((name) => `/${name}`),
        onUse: later.map((name) => `/${name}`),
        models,
      }
      const worker = read('sw.js').toString()
      if (!PLACEHOLDER.test(worker)) throw new Error('public/sw.js has no list to fill in')
      writeFileSync(path.join(outDir, 'sw.js'), worker.replace(PLACEHOLDER, () => `const APP = ${JSON.stringify(app)}`))
    },
  }
}
