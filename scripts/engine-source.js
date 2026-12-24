import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

const engine = new URL('../engine/', import.meta.url)

/** Identifies the Rust code, so a test can tell when the compiled file is out of date */
export function engineSourceHash() {
  const files = ['Cargo.toml', '.cargo/config.toml', ...readdirSync(new URL('src/', engine)).sort().map((name) => `src/${name}`)]
  const hash = createHash('sha256')
  // Git may check files out with other line endings on Windows
  for (const name of files) hash.update(name).update(readFileSync(new URL(name, engine), 'utf8').replaceAll('\r\n', '\n'))
  return hash.digest('hex')
}
