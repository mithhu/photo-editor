/** For tests: the compiled engine and what it was made from */
import { readFileSync } from 'node:fs'
import { engineSourceHash } from './engine-source.js'

const folder = new URL('../src/engine/', import.meta.url)

/** @returns {Uint8Array<ArrayBuffer>} */
export const readEngine = () => new Uint8Array(readFileSync(new URL('photosai.wasm', folder)))

/** @returns {boolean} */
export const isEngineCurrent = () => readFileSync(new URL('engine-source.txt', folder), 'utf8').trim() === engineSourceHash()
