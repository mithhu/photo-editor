/**
 * Fails when the engine gets slower. Machines differ, so the limits are not in
 * milliseconds: each compares Rust with TypeScript on the same machine. They are well
 * below what is normal (docs/PERFORMANCE.md), so a busy machine doesn't fail them.
 */
import { beforeAll, expect, it } from 'vitest'
import { readEngine } from '../../scripts/engine-files.js'
import { denoisePixels } from '../utils/denoisePixels'
import { inpaint } from '../utils/inpaint'
import { applyLUT } from '../utils/lutApply'
import { Engine } from './engine'
import { circleMask, eveningScene, warmLook } from './testPictures'

const WIDTH = 2000, HEIGHT = 1500

let engine: Engine
let photo: Uint8ClampedArray
beforeAll(async () => {
  engine = new Engine((await WebAssembly.instantiate(readEngine())).instance)
  photo = eveningScene(WIDTH, HEIGHT)
})

/** The best of a few runs is the one that other programs disturbed least */
function fastest(run: () => void): number {
  return Math.min(...Array.from({ length: 4 }, () => {
    const start = performance.now()
    run()
    return performance.now() - start
  }))
}

function compare(name: string, slow: () => void, fast: () => void, atLeast: number): void {
  const typescript = fastest(slow), rust = fastest(fast)
  const times = typescript / rust
  console.log(`${name}: TypeScript ${typescript.toFixed(0)} ms, Rust ${rust.toFixed(0)} ms, ${times.toFixed(1)} times faster`)
  expect(times, `${name} got slower`).toBeGreaterThan(atLeast)
}

it('noise reduction', () => {
  const out = new Uint8ClampedArray(photo.length)
  compare('Noise reduction', () => denoisePixels(photo, WIDTH, HEIGHT, 0.5), () => engine.denoise(photo, WIDTH, 0, HEIGHT, 0.5, out), 3)
}, 60_000)

it('colour looks', () => {
  const look = warmLook()
  compare('Colour looks', () => applyLUT(photo.slice(), look), () => applyLUT(photo.slice(), look, engine), 1.5)
}, 60_000)

it('object removal', () => {
  const input = { data: eveningScene(900, 900), mask: circleMask(900, 900, 150), width: 900, height: 900 }
  compare('Object removal', () => inpaint(input), () => inpaint({ ...input, engine }), 1.3)
}, 60_000)
