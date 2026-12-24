# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm dev        # Start dev server at http://localhost:5173
pnpm lint       # ESLint (JS, TS, TSX)
pnpm typecheck  # tsc for src/ and e2e/
pnpm test       # Unit tests (Vitest), one run
pnpm build      # Type check + production build
pnpm preview    # Preview production build
pnpm test:e2e   # Build, then browser tests (Playwright)
pnpm check:size # Startup JavaScript budget; needs a build
pnpm check:speed  # Rust must keep its lead over TypeScript
pnpm build:engine # Compile engine/ (Rust) after changing it
```

One test file: `pnpm test src/render/layout.test.ts`. The pre-commit hook runs lint, typecheck and unit tests; CI (`.github/workflows/ci.yml`) also builds, checks the size and runs the browser tests.

## Architecture

This is a React 19 + TypeScript + Vite photo editor with ML tools that run in the browser. There is no backend.

### State Management

All editing parameters live in a single `EditState` object (70+ fields, defined in `src/types.ts`, initialized in `src/constants.ts`).

- `src/state/history.ts` — pure undo/redo logic (30 steps). A step holds the edits and the photo, so AI tools that replace the photo can be undone. View and tool settings (zoom, brush size, ...) are not undo steps.
- `src/hooks/useEditHistory.ts` — React wrapper. `applyChange(updater, { coalesce: 'key' })` merges consecutive changes with the same key into one step; use it for drags. Sliders use `applySliderChange` / `applyNestedSliderChange`, which group a burst of ticks.
- `src/state/projectStore.ts` + `src/hooks/useProjectSave.ts` — autosave to IndexedDB, one record per open tab (`tabLocks.ts`). `oldProjects.ts` moves saves from earlier versions. Failed saves are shown to the user.
- `src/state/shortcuts.ts` — all keyboard shortcuts, also the list shown in the overlay.
- `src/state/photoWork.ts` — whether an AI job or a removal is running. Dialogs that need the finished photo use `useFinishedPhoto`, which waits for it.

### Rendering Pipeline

`src/render/` is the only renderer. The preview, export, sharing and batch all use it, so they look the same.

| File | Role |
|------|------|
| `layout.ts` | Pure geometry: crop, rotation, flips, perspective, output size |
| `limits.ts` | Largest canvas this device can draw (iOS is much lower) |
| `gradeTiles.ts`, `tilePlan.ts` | Colour grading in tiles when the photo is larger than the graphics card allows |
| `toneMath.ts` | Tone curves; must stay in step with `applyTone` in the shader |
| `renderImage.ts` | `renderImage()` makes the full-quality image; `renderBase()` is the photo + face effects + colour grading |
| `stages.ts` | Everything drawn on top, in order: light leaks, masks, overlays, colour splash, mirror, frame, then brush strokes, shapes, stickers, text, date stamp |
| `retouch.ts` | Healing strokes, magic wand edits and removed objects |
| `removeObject.ts` | Object removal: computed once in `inpaintWorker.ts`, then stored as pixels |
| `faceLayer.ts` | Face effects, made on a crop around each face |
| `strokes.ts`, `textLayout.ts`, `fonts.ts` | Brush strokes, text and font fallbacks |
| `previewSharpness.ts`, `touchedParts.ts` | Sharper preview when zoomed in; only retouched parts are redrawn from the copy |
| `batch.ts` | Which edits carry over to other photos |
| `looks.ts` | Filters stored as a colour table (Vivid). Measured from Apple Photos: `docs/VIVID.md` |
| `changeMask.ts` | Keeps face effects from softening the rest of the photo |
| `pixelWorkerClient.ts` | Oil paint, glitch and LUT, run in `src/workers/pixelWorker.ts` |

Order: retouched photo → crop/rotate/flip → face effects → WebGL colour grading (`src/utils/webglRenderer.ts`) → pixel worker → `drawPostEffects` → `drawOverlays`.

**Layout pixels and output pixels.** Overlay sizes (font size, brush size, frame width) are stored in layout pixels: the CSS pixels of the preview. Output pixels = layout × `pixelRatio`. Exports use a larger `pixelRatio`, not a different code path. In `stages.ts` the context is already scaled, so draw in layout pixels; code that touches raw pixels must multiply its sizes by `pixelRatio`. Shader effects that depend on position use `u_origin` / `u_wholeSize`, and those that read neighbouring pixels must be added to `reachOf()`, or tiles will show seams.

The preview canvas can be larger when zoomed in. Code that measures it should use `previewAtUsualSize`. `drawingMode: 'crop'` shows the uncropped photo without overlays.

**Retouching is non-destructive.** `editState.retouch` is a list of operations in fractions of the source photo. They are replayed onto a copy of the photo, so they keep full resolution and can be undone. Store pixel masks in `EditState` as `ArrayBuffer`, not `Uint8Array`: React's dev build walks typed arrays item by item and freezes.

`EditorCanvas.tsx` shows the preview. Pointer, wheel and touch input is in `src/hooks/useCanvasGestures.ts`. It exposes `renderFull()`, `getOutputSize()`, `frameLikePreview()` and `editSelection()` through a ref; dialogs get these from `App.tsx`. Never export the preview canvas: it is screen-sized. Throw `RenderError` when a render fails, so the dialogs can offer a smaller size.

### Rust Engine

`engine/` (Rust, wasm32 with SIMD) does noise reduction, 3D LUTs and the two slow loops of object removal. `src/engine/engine.ts` copies pixels in and out and is only used in workers.

- After changing Rust code, run `pnpm build:engine` and commit `src/engine/photosai.wasm` and `engine-source.txt`; a test fails otherwise. Vercel has no Rust.
- Every function has a TypeScript twin (`denoisePixels.ts`, `lutApply.ts`, `inpaint.ts`), used when `loadEngine()` gives null. Change both; `src/engine/engine.test.ts` compares them. Object removal must match exactly.
- `docs/PERFORMANCE.md` has the measurements, `docs/RUST_GUIDE.md` explains the code.

### Fix My Photo

The start page opens photos in `FixPhotos.tsx` (`useFixPhotos.ts` works through the list). `src/render/fixPlan.ts` decides what a photo needs, `fixPhoto.ts` does it with the usual renderer. "More tools" hands the photo to the editor with the same settings as ordinary edits. `#speed` shows `SpeedPage.tsx`.

### ML / AI Integration

- **Faces**: MediaPipe Face Mesh, served from our own site (`src/utils/faceMesh.ts`, `getFaces()`). `App.tsx` passes `faceKeypoints` down: `[]` means no face, `null` means not known yet. Detection blocks the page, so it starts only after `EditorCanvas` reports `onShown`. Sizes in face effects must scale with `EffectScale.unit`.
- **Smart crop**: `@tensorflow-models/coco-ssd` (`src/utils/smartCrop.ts`), with faces as fallback. Portrait crop uses the faces.
- **Background removal**: `@imgly/background-removal` (AGPL-3.0). Its engine is served from our own site, the weights come from staticimgly.com.
- **Upscaling**, **noise reduction**, **style transfer**: `src/utils/upscale.ts`, `denoise.ts`, `styleTransfer.ts`

Tools that replace the photo run one at a time through `aiJobs.run` (`src/state/aiJobs.ts`), work on the retouched photo (`bakeRetouch`) and pass the baked operations to `onImageReplace`, so undo restores both.

Load heavy ML libraries with a dynamic `import()`. Use the same model address in development and production: a separate one once hid that the live address had stopped working.

### Security, Offline and Updates

- `vercel.json` sets a Content-Security-Policy, which dev and preview use too. A new external host must be added there, and to `MODEL_FOLDERS` in `vite.config.js` to work offline. No `eval`: `scripts/without-eval.js` patches two libraries at build time and fails the build when they change.
- `public/sw.js` stores the app for offline use; its file list is filled in by `scripts/offline-files.js`. Updates wait until the user presses Update Now (`src/utils/appUpdates.ts`).
- Files copied into the build belong in `public/THIRD-PARTY-NOTICES.txt`.

### Component Structure

- `App.tsx` — Root; switches between fix / editor / collage / batch modes; manages modal state
- `EditorCanvas.tsx` — Preview and all canvas interaction
- `SimpleTools.tsx` — What a photo opens with: Adjust, Filters and Crop, beside the photo or at the bottom of a phone. "More tools" (`allTools` in `App.tsx`) shows the two below instead
- `EditorSidebar.tsx` — Desktop right panel, in sections that open and close
- `MobileBottomTray.tsx` — Mobile bottom sheet
- `src/components/panels/` — Controls shared by the sidebar and the mobile tray
- `EditorHeader.tsx` — Top toolbar (undo/redo, auto-enhance, export, share)
- `Dialog.tsx` / `useDialog` — use for every modal (focus, Escape, labels); `announce()` for status messages; `NumberField` for number inputs

Panels render twice (sidebar and tray), so use `useId` for ids. Import components directly; there is no index file.

### Key Utilities

| File | Role |
|------|------|
| `src/utils/beautyPipeline.ts` | Coordinates face detection + beauty + reshape + makeup |
| `src/utils/webglRenderer.ts` | GPU colour grading. `pixelFilters.ts` does the filter step for thumbnails and must match it |
| `src/utils/filterPreviews.ts` | Thumbnail previews for filter presets |
| `src/utils/lutParser.ts` | Reads `.cube` LUT files |
| `src/utils/magicWand.ts` | Fuzzy selection with feathering |
| `src/data/faceStickers.ts` | 46 face stickers in 6 categories |

### Adding New Features

1. Add fields to `EditState` in `src/types.ts` with defaults in `src/constants.ts`. Old saves are filled in from the defaults.
2. Create a panel component in `src/components/panels/`.
3. Show the panel in a section of `EditorSidebar.tsx` and in `MobileBottomTray.tsx`.
4. Add the drawing to `src/render/`, not to `EditorCanvas.tsx`:
   - Colour or pixel effects on the photo: `renderBase` in `renderImage.ts`. Add the field to `BASE_EDIT_KEYS`, and to `hasColorWork` if it runs on the GPU, or the preview will not update.
   - Anything drawn on top: a step in `stages.ts`.
5. If the feature requires a new utility, add it to `src/utils/`.
6. Add unit tests next to pure logic (`foo.ts` → `foo.test.ts`). Tests run in Node without a DOM or canvas, so keep the maths separate from the drawing. Browser tests are in `e2e/`, with selectors in `e2e/app.ts`; check what people see or download.

### Lint Rules

ESLint uses the recommended JS and TypeScript rules plus `rules-of-hooks` and `exhaustive-deps`. The React Compiler rules are off because the project does not use the compiler. Don't use `any` or disable comments.

### Performance Notes

- Face detection is expensive — use the `faceKeypoints` passed from `App.tsx`; don't detect again
- Use `useThrottledDraw.ts` for operations triggered by continuous pointer events
- Lazy-load heavy components with `lazyPart` (`src/utils/lazyPart.ts`), not `React.lazy`, which never retries a failed download
