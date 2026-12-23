/**
 * Fails when the JavaScript loaded with the first page has grown too much.
 * Run after a build: node scripts/check-bundle-size.js
 *
 * If the growth is worth it, raise the budget in the same commit. If not, load
 * the new code with a dynamic import() so it arrives only when it is needed.
 */

import { readFileSync, statSync } from 'node:fs'

const BUDGET_KB = 300

const html = readFileSync('dist/index.html', 'utf8')
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((match) => match[1])
if (files.length === 0) throw new Error('No JavaScript found in dist/index.html')

const sizeKb = files.reduce((total, file) => total + statSync(`dist/${file}`).size, 0) / 1000
const summary = `JavaScript at startup: ${sizeKb.toFixed(1)} kB (budget ${BUDGET_KB} kB)`

if (sizeKb > BUDGET_KB) {
  console.error(`${summary}\nToo big: ${files.join(', ')}. See scripts/check-bundle-size.js.`)
  process.exitCode = 1
} else {
  console.log(summary)
}
