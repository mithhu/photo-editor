# Making PhotosAI fast

What was slow, what was done about it, and what was left alone. Try it on your own device: open the app with `#speed` at the end of the address.

## In short

Three slow steps now run in Rust, compiled to WebAssembly. Times for a photo of 12 megapixels (object removal: a hole of 300 pixels across), one worker each:

| Step | TypeScript | Rust | Gain |
|------|-----------:|-----:|-----:|
| Noise reduction | 2.4 s | 0.40 s | 6× |
| Imported colour looks | 1.0 s | 0.19 s | 5× |
| Object removal | 1.5 s | 0.74 s | 2× |

Measured on 24 December 2026 in Chromium on a cloud machine with two processor cores and no graphics card, with the test on the speed page (middle of up to three runs). Safari's engine (WebKitGTK) on the same machine gained less: 4×, 3.5× and 2×. Your numbers will differ, so try the speed page.

## Measure first

"Rewrite it in Rust" was the idea. Measuring changed it in three ways.

**1. Rust by itself hardly helped.** The first Rust version of the noise reduction was a line-by-line copy. Browsers compile TypeScript to machine code too, so it was only 1.2 to 1.6 times faster. The gain came from SIMD: instructions that do the same sum on four numbers at once. JavaScript has no way to ask for them. WebAssembly does.

**2. Most of the app would gain nothing.** The light and colour sliders already run on the graphics card, which works on thousands of pixels at a time. They stay there.

**3. Object removal was not one slow thing.** A profile showed about 60% of its time in two loops: comparing patches, and adding up the winners. Only those are in Rust; about 500 lines of TypeScript around them stayed. That also sets a ceiling. If 60% of the work took no time at all, the whole would be 2.5 times faster (Amdahl's law). It is 2 times faster, so there is little left to win without moving the rest.

## What else mattered

- **Bounds checks.** Rust checks every array access. In the innermost loop of the noise reduction that cost about a quarter of the time. Rather than switching the checks off with `unsafe`, the loop takes a window of a fixed size once per row, and the compiler can see that everything inside it is in range.
- **Several workers.** The photo is cut into bands of rows, and each is cleaned in its own worker, up to four. Each band brings along the few rows above and below that its edges need, so no seam shows.
- **Small pieces.** Photos go through the engine 128 rows at a time. WebAssembly memory can grow but never shrink, so a whole photo would stay in memory for as long as the worker lives.
- **A better algorithm helps both.** A photo has only 256 values per channel, so where each one falls in a colour table is worked out once instead of for each pixel. That made the TypeScript version faster too, and the comparison fair.

## The result must not change

A fast wrong picture is worse than a slow right one. Each Rust function has a TypeScript twin, used in browsers that can't run it (Safari before 16.4). Tests compare the two:

- Object removal is identical, byte for byte. Each choice depends on the one before, so a tiny rounding difference would grow into another picture. The Rust code uses 64-bit numbers wherever JavaScript does.
- Noise reduction and colour looks use 32-bit numbers, as four of them fit in one instruction. No colour value differs by more than 1 of 255.

## Keeping it fast

`pnpm check:speed` runs both versions and fails when Rust loses its lead. It compares the two on the same machine rather than against a number of milliseconds, which would fail on a slower one. The limits are well below normal, because shared machines are noisy: it catches a step that got much slower, not one that lost 10%.

## Not done

- **Threads with shared memory.** They would save copying the pixels to the workers. They need two HTTP headers that can also block files from other sites, such as the AI models.
- **WebGPU for the noise reduction.** It would probably be faster still. It is not available everywhere, so the processor version would be needed anyway.
