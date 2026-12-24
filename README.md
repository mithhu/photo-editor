# PhotosAI

Fixes dark, grainy and dull photos in one tap, on your own device. A full photo editor is one more tap away. Built with React 19, TypeScript, Rust (WebAssembly) and Vite.

**Live:** [photosai.vercel.app](https://photosai.vercel.app) · **Speed test on your device:** [photosai.vercel.app/#speed](https://photosai.vercel.app/#speed) · **How it was made fast:** [docs/PERFORMANCE.md](docs/PERFORMANCE.md)

## Features

- **Fix my photo** — one photo or many: light, colour and noise are corrected by themselves, and good photos are left alone. Compare before and after, save, or go on in the editor
- **Adjust** — brightness, contrast, exposure, highlights, shadows, warmth, tint, vibrance, clarity, dehaze, vignette, white balance presets, histogram, one-click auto-enhance
- **Crop and transform** — fixed ratios or free crop with handles, rotate, flip, perspective, resize
- **Colour** — curves, HSL, colour wheels, split tone, channel mixer, gradient map, `.cube` LUT import
- **Filters** — 147 presets and 30 film emulations, with an adjustable strength. Vivid, Vivid Warm and Vivid Cool are [measured to match Apple Photos](docs/VIVID.md)
- **Effects** — grain, tilt-shift, light leaks, sharpen, glitch, oil paint, posterize, solarize, emboss, chromatic aberration, colour splash, mirror, frames, date stamp, overlays such as snow and bokeh
- **Draw and retouch** — brush, eraser, blur brush, heal/clone, object removal, magic wand, eyedropper, radial and linear masks
- **Text and stickers** — text overlays, 31 text templates, shapes, emoji stickers, 46 face stickers, mood quotes, layer list with opacity and blend modes
- **Face tools** — skin smoothing, reshape, makeup, expressions, ageing, lookalike match
- **AI tools** — background removal and replacement, smart crop, portrait crop, style transfer, 2x upscale; plus noise reduction and a photo score
- **Collage and batch** — combine photos in 7 layouts, or apply one edit to many photos
- **Save and share** — undo/redo, autosave in the browser, before/after view, PNG/JPEG/WebP export at the photo's own resolution, size presets, watermark, share sheet
- **Installable and offline** — works as a PWA on phones and desktops. After one visit it opens, edits and exports without a connection; each AI tool needs one the first time

Uploads are limited to 20 MB and 8192 px per side.

## Privacy

Your photos are edited in the browser and are not uploaded. Unfinished work is saved on your device: up to five projects, until you choose New or Discard. All code comes from the site itself. The app does use the network for:

- **AI models**, which are data files downloaded when a tool first needs them. These come from other sites, which see your IP address but not your photo: `staticimgly.com` (background removal), `storage.googleapis.com` (Smart Crop) and `cdn.jsdelivr.net` (style transfer and upscaling, with `unpkg.com` as a backup for upscaling). The face model comes from the site itself and starts loading when you open a photo.
- **Anonymous usage and speed statistics**, sent to Vercel Analytics and Speed Insights.

A Content-Security-Policy (in `vercel.json`) makes the browser block code from, and connections to, any other site.

If you use Share, the photo goes to the app you pick.

## Development

Needs Node.js 22 and [pnpm](https://pnpm.io) 9.

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

| Command | What it does |
|---------|--------------|
| `pnpm lint` | ESLint on all JavaScript and TypeScript |
| `pnpm typecheck` | TypeScript, without writing files |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm test:e2e` | Browser tests (Playwright) on a fresh production build |
| `pnpm build` | Type check, then production build in `dist/` |
| `pnpm build:engine` | Compile the Rust code in `engine/`. Needs `rustup target add wasm32-unknown-unknown` once |
| `pnpm check:speed` | Fails if the Rust code loses its lead over the TypeScript version |
| `pnpm check:size` | After a build: fails if the JavaScript loaded at startup is over budget |
| `pnpm preview` | Serve the production build |

Before the first `pnpm test:e2e`, run `pnpm exec playwright install chromium webkit`. To use a Chromium you already have, set `PW_CHROMIUM_PATH` to it and add `--project=desktop --project=mobile`.

Lint, type check and unit tests run before each commit. GitHub Actions runs them again with a build, the size check and the browser tests. Vercel deploys with `pnpm build`.

## Docs

| File | Purpose |
|------|---------|
| `CLAUDE.md` | Architecture overview |
| `docs/PERFORMANCE.md` | What was slow, how it was measured and what was done |
| `docs/RUST_GUIDE.md` | The Rust code explained step by step |
| `docs/ROADMAP.md` | Plans and priorities |
| `docs/PROGRESS.md` | What's built (update when adding features) |
| `docs/CODE_STYLE.md` | Coding conventions |
| `docs/OPEN_SOURCE_REFS.md` | Open source projects to learn from |

## Licence

Copyright (C) 2026 Mahamudul Hasan Mithhu

PhotosAI is free software under the [GNU Affero General Public License, version 3](LICENSE). You may use, change and share it. If you share a changed version, or let people use one over a network, you must offer them its source code under the same licence. It comes without any warranty.

The app links to this repository from its start page. Whatever is live must also be here, so push every change you deploy.

## Third-party licences

[`public/THIRD-PARTY-NOTICES.txt`](public/THIRD-PARTY-NOTICES.txt) lists the libraries and models the app uses. `@imgly/background-removal` is licensed under the AGPL-3.0.
