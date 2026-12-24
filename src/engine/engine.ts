/**
 * Talks to the Rust engine (engine/, compiled to photosai.wasm). Everything in here
 * runs in workers. `loadEngine` gives null when the browser can't run it, and
 * callers then use the TypeScript versions of the same work.
 */
import type { ParsedLUT } from '../utils/lutParser'

interface EngineExports {
  memory: WebAssembly.Memory
  reserve: (bytes: number) => number
  denoise: (src: number, width: number, height: number, from: number, to: number, strength: number, out: number) => void
  apply_lut: (pixels: number, pixelBytes: number, table: number, size: number, domain: number) => void
  match_patches: (
    image: number, valid: number, w: number, h: number, guide: number,
    active: number, sx: number, sy: number, cost: number, x0: number, y0: number, fw: number, fh: number,
    reach: number, bothWays: number, seed: number,
  ) => number
  add_patches: (
    image: number, w: number, h: number, active: number, sx: number, sy: number, trust: number,
    fw: number, fh: number, sum: number, weight: number,
  ) => void
}

type Numbers = Uint8Array | Uint8ClampedArray | Int32Array | Float32Array | Float64Array

const LUT_CHUNK = 4 * 256 * 1024

const align = (bytes: number): number => Math.ceil(bytes / 16) * 16

export class Engine {
  private readonly rust: EngineExports

  constructor(instance: WebAssembly.Instance) {
    this.rust = instance.exports as unknown as EngineExports
  }

  /** Copies the arrays into the engine's memory and gives their addresses, 0 for null */
  private send(arrays: (Numbers | null)[], extraBytes = 0): number[] {
    let at = this.rust.reserve(arrays.reduce((sum, a) => sum + align(a?.byteLength ?? 0), align(extraBytes)))
    const addresses = arrays.map((array) => {
      if (!array) return 0
      const address = at
      new Uint8Array(this.rust.memory.buffer, address, array.byteLength).set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength))
      at += align(array.byteLength)
      return address
    })
    return [...addresses, at]
  }

  /** Copies an array back out. Memory can move when it grows, so always look it up again. */
  private receive(address: number, into: Numbers): void {
    new Uint8Array(into.buffer, into.byteOffset, into.byteLength).set(new Uint8Array(this.rust.memory.buffer, address, into.byteLength))
  }

  /** Rows `from` to `to` with less noise, written to `out` */
  denoise(src: Uint8ClampedArray, width: number, from: number, to: number, strength: number, out: Uint8ClampedArray): void {
    const [pixels, result] = this.send([src], out.byteLength)
    this.rust.denoise(pixels, width, src.length / 4 / width, from, to, strength, result)
    this.receive(result, out)
  }

  /** Same as applyLUT, for 3D looks. Changes `pixels`. */
  applyLUT(pixels: Uint8ClampedArray, { size, data, domainMin, domainMax }: ParsedLUT): void {
    // Rust reads four numbers for each colour of three
    const table = new Float32Array(size ** 3 * 3 + 1)
    table.set(data.subarray(0, table.length - 1))
    const [tableAt, domainAt, chunkAt] = this.send([table, Float32Array.from([...domainMin, ...domainMax])], LUT_CHUNK)
    for (let start = 0; start < pixels.length; start += LUT_CHUNK) {
      const chunk = pixels.subarray(start, start + LUT_CHUNK)
      new Uint8Array(this.rust.memory.buffer, chunkAt, chunk.length).set(chunk)
      this.rust.apply_lut(chunkAt, chunk.length, tableAt, size, domainAt)
      this.receive(chunkAt, chunk)
    }
  }

  /** One round of `measure` and `search` in inpaint.ts. Changes `sx`, `sy` and `cost`; returns the new seed. */
  matchPatches(
    { img, valid, w, h }: { img: Uint8ClampedArray; valid: Uint8Array; w: number; h: number },
    guide: Float32Array | null,
    field: { active: Uint8Array; sx: Int32Array; sy: Int32Array; cost: Float32Array; x0: number; y0: number; w: number; h: number },
    reach: number,
    bothWays: boolean,
    seed: number,
  ): number {
    const [image, known, guideAt, active, sx, sy, cost] = this.send([img, valid, guide, field.active, field.sx, field.sy, field.cost])
    const next = this.rust.match_patches(
      image, known, w, h, guideAt, active, sx, sy, cost, field.x0, field.y0, field.w, field.h, reach, bothWays ? 1 : 0, seed,
    )
    this.receive(sx, field.sx)
    this.receive(sy, field.sy)
    this.receive(cost, field.cost)
    return next
  }

  /** Adds up the matched patches times their trust, as in `vote` in inpaint.ts */
  addPatches(
    { img, w, h }: { img: Uint8ClampedArray; w: number; h: number },
    field: { active: Uint8Array; sx: Int32Array; sy: Int32Array; w: number; h: number },
    trust: Float64Array,
    sum: Float32Array,
    weight: Float32Array,
  ): void {
    const [image, active, sx, sy, trustAt, sumAt, weightAt] = this.send([img, field.active, field.sx, field.sy, trust, sum, weight])
    this.rust.add_patches(image, w, h, active, sx, sy, trustAt, field.w, field.h, sumAt, weightAt)
    this.receive(sumAt, sum)
    this.receive(weightAt, weight)
  }
}

let loading: Promise<Engine | null> | null = null

/** The engine, or null if this browser can't run it or it could not be downloaded. */
export function loadEngine(): Promise<Engine | null> {
  loading ??= fetch(new URL('./photosai.wasm', import.meta.url))
    .then((response) => {
      if (!response.ok) throw new Error(`The engine could not be downloaded (${response.status})`)
      return response.arrayBuffer()
    })
    .then((bytes) => WebAssembly.instantiate(bytes))
    .then(({ instance }) => new Engine(instance))
    .catch((error: unknown) => {
      console.warn('[Engine] Using the slower version instead.', error)
      return null
    })
  return loading
}
