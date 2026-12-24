/**
 * Compiles engine/ (Rust) to src/engine/photosai.wasm. Run it after changing the Rust code:
 *
 *   rustup target add wasm32-unknown-unknown   (once)
 *   pnpm build:engine
 *
 * The result is committed, so that nobody needs Rust to work on the rest of the app, nor
 * does the host that deploys it. engine-source.txt records the code it was made from.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { engineSourceHash } from './engine-source.js'

const engine = fileURLToPath(new URL('../engine', import.meta.url))
const output = fileURLToPath(new URL('../src/engine/', import.meta.url))

execFileSync('cargo', ['build', '--release', '--locked', '--target', 'wasm32-unknown-unknown'], { cwd: engine, stdio: 'inherit' })
copyFileSync(`${engine}/target/wasm32-unknown-unknown/release/photosai_engine.wasm`, `${output}photosai.wasm`)
writeFileSync(`${output}engine-source.txt`, `${engineSourceHash()}\n`)
console.log(`src/engine/photosai.wasm: ${(statSync(`${output}photosai.wasm`).size / 1000).toFixed(1)} kB`)
