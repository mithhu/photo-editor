# The Rust code, explained

For someone who knows TypeScript and has not written Rust. The code is in `engine/src`, about 560 lines. Read this next to it.

## How the pieces fit

```
page ──photo──▶ worker (TypeScript) ──pixels──▶ engine (Rust) ──pixels──▶ worker ──▶ page
```

| File | What it does |
|------|--------------|
| `engine/src/lib.rs` | The functions that JavaScript can call |
| `engine/src/denoise.rs` | Noise reduction |
| `engine/src/lut.rs` | Imported colour looks |
| `engine/src/patches.rs` | The two slow loops of object removal |
| `engine/src/simd.rs` | Loading and saving four numbers at once |
| `src/engine/engine.ts` | The TypeScript side: copies pixels in and out |
| `src/engine/photosai.wasm` | The compiled result, 33 kB |

`pnpm build:engine` compiles it. The result is committed, so Vercel and other people don't need Rust.

## WebAssembly in one minute

WebAssembly is a compact machine-like code that browsers run next to JavaScript. It has its own block of memory, which JavaScript sees as one large `ArrayBuffer`. Functions only take and return numbers. So to hand over a photo:

1. JavaScript calls `reserve(bytes)`. Rust makes room and returns an address, which is just a position in that block.
2. JavaScript copies the pixels to that address.
3. JavaScript calls `denoise(address, width, ...)`.
4. JavaScript copies the result out.

## Words you will meet

- **`&[u8]`** is a slice: a view of some bytes, like `Uint8Array.subarray`. `&mut [u8]` is one you may change. Rust makes sure nobody else reads it meanwhile.
- **`unsafe`** marks code in which the compiler can't check something, so a person has to. Here it is only in `lib.rs`, where an address from JavaScript becomes a slice: Rust can't know whether JavaScript told the truth about the length. Each has a `# Safety` note that says what must be true.
- **`v128`** is 128 bits: four 32-bit numbers side by side. `f32x4_add(a, b)` adds four pairs at once. That is SIMD: single instruction, multiple data.
- **`<const RADIUS: usize>`** makes a separate copy of a function for each value. The compiler can then unroll the loops, as it knows how often they run.

## Noise reduction, step by step

Every pixel becomes an average of its neighbours. A neighbour of a similar colour counts a lot, a different one not at all. Grain averages out, while an edge between dark and light stays sharp. This is called a bilateral filter.

1. **Unpack.** Photos store pixels as RGBARGBA. To work on four reds at once, they must be next to each other, so `Rows` keeps red, green, blue and alpha apart. It holds only the few rows in use. Moving down a row replaces the oldest.
2. **Compare.** For four pixels at a time, and for each neighbour, work out how far the colours are apart.
3. **Choose without `if`.** Four pixels can't take different branches. The comparison gives all ones or all zeros for each, and "and" with the weight keeps it or makes it zero.
4. **Mix** the average with the original according to the strength, and pack the four pixels again.

## Colour looks

A look (`.cube` file) is a cube of colours, often 33 × 33 × 33. A pixel's red, green and blue say where it is in the cube. It usually lands between eight entries, and gets a blend of them. Here the four numbers in a `v128` are red, green, blue and one unused, so one instruction blends a whole colour.

## Object removal

To fill a hole, take each small patch at its edge and find the patch elsewhere in the photo that looks most like it. Trying them all would take hours. PatchMatch starts with random guesses and improves them in two ways: a neighbour's good match, moved by one pixel, is probably good for me too, and a few random tries close to the best so far.

`difference` compares two patches of 7 × 7 pixels and stops as soon as it is worse than the best. It runs millions of times, which is why it is worth having in Rust.

## Questions you may be asked

**Why not write everything in Rust?** The sliders run on the graphics card. The interface is mostly waiting for people. Copying data to WebAssembly costs time as well. It only pays for long loops over many pixels.

**Isn't JavaScript slow?** Not in this case. A plain copy in Rust was 1.2 to 1.6 times faster. SIMD made the difference.

**How do you know both versions do the same?** Tests compare them on noise, see-through pixels and widths that don't divide by four. Object removal must match exactly.

**What if the browser doesn't support it?** `loadEngine` returns `null`, and the worker uses the TypeScript version. A browser test blocks the file to check that.

**Why commit a compiled file? Could it be out of date?** So that nobody needs Rust to build the app. `engine-source.txt` holds a fingerprint of the Rust code, and a test fails when it no longer matches.

**What would you do next?** Try WebGPU for the noise reduction, with this version for devices that lack it.

## Try it yourself

Change `20.0 + strength * 40.0` in `denoise.rs` to `10.0 + strength * 10.0`, run `pnpm build:engine` and `pnpm test src/engine`. The test that compares both versions fails and tells you by how much. In the app, edges get sharper and more grain stays. Then change it back.
