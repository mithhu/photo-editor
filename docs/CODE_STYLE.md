# PhotosAI — Coding Style Guide

> For AI agents and developers. Follow these conventions in future work.

---

## Project Overview

- **Stack:** React 19, TypeScript, Vite 7, Tailwind CSS v4
- **Purpose:** Web-based photo editor (Prequel/Photopea-style)
- **State:** useState + custom hooks; undo logic in `src/state/`

---

## 1. File & Folder Structure

```
src/
├── App.tsx              # Root: modes, dialogs, wiring
├── main.tsx
├── index.css
├── types.ts             # EditState and shared types
├── constants.ts         # INITIAL_EDIT_STATE, FILTER_PRESETS, etc.
├── components/          # One component per file
│   ├── index.ts         # Barrel exports
│   └── panels/          # Controls shared by sidebar and mobile tray
├── hooks/               # useEditHistory, useProjectSave, ...
├── state/               # Undo history and project storage, no React
├── render/              # The one renderer: preview, export, batch
├── workers/             # Pixel work off the main thread
├── data/                # Stickers, templates, quotes
└── utils/               # Everything else
```

### Rules
- **One component per file.** Split large files where it helps; some older ones are too long.
- **No barrel exports**: import each component from its own file, or the first download gets every panel. Load large ones with `React.lazy`.
- **No circular imports.**

---

## 2. React Conventions

### Components
- **Functional components only.** No class components.
- **Named exports** for components: `export function EditorSidebar() { ... }`
- **Default export** only for `App.tsx`.

### Hooks
- Extract reusable state/logic into custom hooks (`useEditHistory`, etc.).
- Use `useCallback` for handlers passed to child components.
- Use `useRef` for DOM refs (canvas, input); avoid in deps unless ESLint requires.
- Use `useEffect` for side effects; keep deps accurate.

### Props
- Destructure props at the top of the component.
- Type props with an interface named `<Component>Props`.
- No `any`; use `unknown` and narrow it. No `eslint-disable` or `@ts-ignore`.

### Example
```tsx
interface EditorSidebarProps {
  editState: EditState
  applyChange: (updater: EditStateUpdater) => void
}

export function EditorSidebar({ editState, applyChange }: EditorSidebarProps) {
  const { brightness, contrast, saturation } = editState
  // ...
}
```

---

## 3. Naming Conventions

| Type | Convention | Example |
|------|------------|---------|
| Component files | PascalCase | `EditorCanvas.tsx` |
| Hook files | camelCase + `use` | `useEditHistory.ts` |
| Constants | UPPER_SNAKE | `INITIAL_EDIT_STATE`, `FILTER_PRESETS` |
| Event handlers | `handle` + Noun | `handleImageLoad`, `handleDownload` |
| Boolean state | `is` / `can` / `has` | `canUndo`, `canRedo` |
| Callbacks from parent | `on` + Verb | `onImageLoad`, `onUndo` |

---

## 4. Styling (Tailwind)

- **Tailwind only.** No CSS modules, styled-components, or inline styles (except dynamic values).
- **Color palette:** `zinc` for UI, `indigo` for accent/primary actions.
- **Semantic classes:**
  - `text-zinc-300`, `text-zinc-400` — body/secondary text
  - `bg-zinc-900`, `bg-zinc-800` — panels, cards
  - `border-zinc-700`, `border-zinc-800` — borders
  - `accent-indigo-500` — sliders, checkboxes
  - `bg-indigo-500` — primary buttons (Download)
- **Responsive:** Use `lg:` for layout shifts (e.g. sidebar: `lg:w-80`).

---

## 5. State Management

### Current
- `useState` for local state.
- `useEditHistory` for edit state + undo/redo. Give a drag a `coalesce` key so it is one undo step.
- `useProjectSave` autosaves to IndexedDB. Tell the user when saving fails.
- No global store yet.

### Future (if needed)
- Prefer **Zustand** over Redux for simplicity.
- Keep `EditState` plain data (numbers, strings, arrays, typed arrays): it is saved and restored.

---

## 6. Canvas & Image Logic

- All drawing that changes the photo lives in `src/render/`, so preview and export match. `EditorCanvas.tsx` handles input and shows the preview.
- Geometry (crop, rotation, output size) lives in `render/layout.ts`.
- Store overlay sizes in layout pixels. Multiply raw-pixel sizes by `pixelRatio`.
- Don't use `ctx.filter`: Safari does not support it. Colour work goes in `webglRenderer.ts`.

---

## 7. Adding New Features

1. **Constants** — Add to `constants.ts` if shared (e.g. new filter presets).
2. **Components** — Create in `components/panels/` for editor controls, `components/` otherwise.
3. **Hooks** — Create in `hooks/` for reusable logic.
4. **Rendering** — Follow "Adding New Features" in `CLAUDE.md`.
5. **Tests** — Put `foo.test.ts` next to `foo.ts` for pure logic.
6. **Browser tests** — If a bug could lose work or spoil a photo, cover it in `e2e/`. Check what people see or download, not internals.
7. **Docs** — After commit, update `docs/PROGRESS.md` and `docs/ROADMAP.md`.

---

## 8. Code Quality

- `pnpm lint`, `pnpm typecheck` and `pnpm test` run before each commit and in CI. CI also runs `pnpm check:size` and `pnpm test:e2e`.
- Browser tests: one file is `pnpm test:e2e e2e/undo.spec.ts`; one browser is `--project=desktop`, `mobile` or `webkit`. Selectors go in `e2e/app.ts`, test photos are made in `e2e/photos.ts`. Any page or console error fails a test.
- Keep components focused; extract subcomponents when they exceed ~80 lines.
- Prefer early returns over nested conditionals.
- Comment non-obvious logic (crop math, rotation transforms).

---

## 9. docs/ (Committed)

- `docs/` contains team-facing docs: `ROADMAP.md`, `PROGRESS.md`, `OPEN_SOURCE_REFS.md`, `CODE_STYLE.md`.
- These are committed so all contributors have them when they clone.
- Update `docs/PROGRESS.md` and `docs/ROADMAP.md` when completing features.

---

*Last updated: Dec 2026*
