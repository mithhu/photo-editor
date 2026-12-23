import { useState, useCallback, useEffect, useRef, type ReactNode, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react'
import { COLLAGE_LAYOUTS, type CollageLayout } from '../data/collageLayouts'
import { useIncomingPhotos } from '../hooks/useIncomingPhotos'
import type { Size } from '../render/layout'
import { getRenderLimits } from '../render/limits'
import {
  addPhotos, CENTERED, cellPixels, changeCellCount, collageSize, emptyPlacement, MAX_ZOOM, movePhoto, placeWaiting, spacingScale, visiblePart,
  type PhotoView, type Placement,
} from '../state/collage'
import { announce } from '../utils/announce'
import { openPhoto, toDataUrl } from '../utils/openPhoto'
import { waitForPaint } from '../utils/usePrepared'
import { OpenPhotoStatus, type OpenPhotoMessage } from './OpenPhotoStatus'

interface OutputSize extends Size {
  id: string
  label: string
}

const OUTPUT_SIZES: OutputSize[] = [
  { id: 'sq', label: '1:1 Square', w: 1080, h: 1080 },
  { id: 'portrait', label: '4:5 Portrait', w: 1080, h: 1350 },
  { id: 'story', label: '9:16 Story', w: 1080, h: 1920 },
  { id: 'landscape', label: '16:9 Wide', w: 1920, h: 1080 },
]

const MAX_PHOTOS = 30
/** Photos are shown as copies this size, so a page full of large ones doesn't run out of memory */
const COPY_SIZE = 1200

interface CollagePhoto {
  id: number
  /** The photo at full size, only decoded while the collage is made */
  blob: Blob
  size: Size
  /** Object URL of a small copy, to show */
  url: string
  view: PhotoView
}

interface Drag {
  pointerId: number
  x: number
  y: number
  view: PhotoView
  moved: boolean
}

let nextId = 0

async function decode<T>(blob: Blob, read: (img: HTMLImageElement) => T | Promise<T>): Promise<T> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return await read(img)
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function readPhoto(file: File): Promise<{ photo: CollagePhoto; note: string | null }> {
  const { blob, note } = await openPhoto(file)
  return decode(blob, async (img) => {
    const size = { w: img.naturalWidth, h: img.naturalHeight }
    const fit = COPY_SIZE / Math.max(size.w, size.h)
    let copy: Blob | null = null
    if (fit < 1) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(size.w * fit))
      canvas.height = Math.max(1, Math.round(size.h * fit))
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9))
      }
    }
    return { photo: { id: ++nextId, blob, size, url: URL.createObjectURL(copy ?? blob), view: CENTERED }, note }
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const messageOf = (err: unknown): string => (err instanceof Error && err.name === 'Error' ? err.message : 'This photo could not be opened.')

const TOOL_BUTTON = 'px-3 py-1.5 text-xs rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 transition-colors'

interface CollageBuilderProps {
  onComplete: (dataUrl: string) => void
  onBack: () => void
}

export function CollageBuilder({ onComplete, onBack }: CollageBuilderProps): React.JSX.Element {
  const [layout, setLayout] = useState<CollageLayout>(COLLAGE_LAYOUTS[3])
  const [placement, setPlacement] = useState<Placement<CollagePhoto>>(() => emptyPlacement(COLLAGE_LAYOUTS[3].cells.length))
  const [selected, setSelected] = useState<number | null>(null)
  const [gap, setGap] = useState<number>(4)
  const [radius, setRadius] = useState<number>(8)
  const [bgColor, setBgColor] = useState<string>('#000000')
  const [outputSize, setOutputSize] = useState<OutputSize>(OUTPUT_SIZES[0])
  const [creating, setCreating] = useState<boolean>(false)
  const [opening, setOpening] = useState<boolean>(false)
  const [message, setMessage] = useState<OpenPhotoMessage | null>(null)
  const [shown, setShown] = useState<Size | null>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const mountedRef = useRef<boolean>(true)
  const placementRef = useRef(placement)
  useEffect(() => { placementRef.current = placement }, [placement])

  useEffect(() => {
    const el = previewRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setShown({ w: entry.contentRect.width, h: entry.contentRect.height }))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      const { cells, waiting } = placementRef.current
      for (const photo of [...cells, ...waiting]) if (photo) URL.revokeObjectURL(photo.url)
    }
  }, [])

  const { cells, waiting } = placement
  const placed = cells.flatMap((photo, i) => (photo ? [{ photo: photo.size, cell: layout.cells[i], view: photo.view }] : []))
  const finalSize = collageSize(outputSize, placed, gap, getRenderLimits())
  const canCreate = placed.length > 0
  const current = selected === null ? null : cells[selected]

  const addFiles = async (files: File[], at: number | null): Promise<void> => {
    if (opening || creating || files.length === 0) return
    setOpening(true)
    setMessage(null)
    const room = MAX_PHOTOS - placed.length - waiting.length + (at !== null && cells[at] ? 1 : 0)
    const added: CollagePhoto[] = []
    const problems: string[] = []
    const notes: string[] = []
    for (const file of files.slice(0, room)) {
      try {
        const { photo, note } = await readPhoto(file)
        added.push(photo)
        if (note) notes.push(note)
      } catch (err: unknown) {
        problems.push(files.length > 1 ? `${file.name}: ${messageOf(err)}` : messageOf(err))
      }
    }
    if (files.length > room) problems.push(`A collage can have up to ${MAX_PHOTOS} photos, so ${files.length - room} were left out.`)
    if (!mountedRef.current) {
      added.forEach((photo) => URL.revokeObjectURL(photo.url))
      return
    }
    const replaced = at !== null && added.length > 0 ? cells[at] : null
    if (replaced) URL.revokeObjectURL(replaced.url)
    setPlacement((prev) => addPhotos(prev, added, at))
    if (added.length > 0) announce(`${added.length} photo${added.length === 1 ? '' : 's'} added`)
    if (problems.length > 0) setMessage({ kind: 'error', text: problems.join(' ') })
    else if (notes.length > 0) setMessage({ kind: 'note', text: notes[0] })
    setOpening(false)
  }

  const chooseFiles = (at: number): void => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.multiple = true
    input.onchange = () => void addFiles(Array.from(input.files ?? []), at)
    input.click()
  }

  const dragging = useIncomingPhotos((files) => void addFiles(files, null))

  const chooseLayout = (next: CollageLayout): void => {
    const changed = changeCellCount(placement, next.cells.length)
    setLayout(next)
    setPlacement(changed)
    setSelected(null)
    if (changed.waiting.length > waiting.length) announce(`${changed.waiting.length} photos don't fit this layout. They are kept below the collage.`)
  }

  const removeCell = (index: number): void => {
    const photo = cells[index]
    if (!photo) return
    URL.revokeObjectURL(photo.url)
    setPlacement((prev) => ({ ...prev, cells: prev.cells.map((p, i) => (i === index ? null : p)) }))
    setSelected(null)
    announce('Photo removed')
  }

  const setView = useCallback((index: number, change: (view: PhotoView, photo: CollagePhoto) => PhotoView): void => {
    setPlacement((prev) => ({ ...prev, cells: prev.cells.map((p, i) => (p && i === index ? { ...p, view: change(p.view, p) } : p)) }))
  }, [])

  const emptyCell = cells.indexOf(null)
  const swapTarget = selected ?? (emptyCell >= 0 ? emptyCell : null)

  const createCollage = async (): Promise<void> => {
    setCreating(true)
    setMessage(null)
    try {
      await waitForPaint()
      const canvas = document.createElement('canvas')
      canvas.width = finalSize.w
      canvas.height = finalSize.h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('This device ran out of memory. Close other tabs and try again.')
      ctx.imageSmoothingQuality = 'high'
      ctx.fillStyle = bgColor
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      // One at a time, so only one large photo is in memory
      for (const [i, photo] of cells.entries()) {
        if (!photo) continue
        const cell = cellPixels(layout.cells[i], finalSize, gap)
        await decode(photo.blob, (img) => {
          const part = visiblePart(photo.size, cell, photo.view)
          ctx.save()
          roundRect(ctx, cell.x, cell.y, cell.w, cell.h, radius * spacingScale(finalSize))
          ctx.clip()
          ctx.drawImage(img, part.x, part.y, part.w, part.h, cell.x, cell.y, cell.w, cell.h)
          ctx.restore()
        })
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95))
      canvas.width = canvas.height = 0
      if (!blob) throw new Error('The collage could not be made. Close other tabs and try again.')
      const result = await toDataUrl(blob)
      if (mountedRef.current) onComplete(result)
    } catch (err: unknown) {
      console.warn('[Collage]', err)
      setMessage({ kind: 'error', text: err instanceof Error && err.name === 'Error' ? err.message : 'The collage could not be made. Your photos are still here, so you can try again.' })
    } finally {
      if (mountedRef.current) setCreating(false)
    }
  }

  const renderPhoto = (photo: CollagePhoto, index: number, cell: Size, corner: number): ReactNode => {
    const { zoom, x, y } = photo.view
    const isSelected = selected === index
    const position = `${x * 100}% ${y * 100}%`

    const handleDown = (e: PointerEvent<HTMLButtonElement>): void => {
      // On a touch screen the page must still scroll, so there a photo is chosen first
      if (e.button !== 0 || !e.isPrimary || (e.pointerType === 'touch' && !isSelected)) return
      dragRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, view: photo.view, moved: false }
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const handleMove = (e: PointerEvent<HTMLButtonElement>): void => {
      const drag = dragRef.current
      if (drag?.pointerId !== e.pointerId) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 3) return
      drag.moved = true
      setSelected(index)
      setView(index, () => movePhoto(drag.view, photo.size, cell, dx, dy))
    }
    const handleKey = (e: KeyboardEvent<HTMLButtonElement>): void => {
      const moves: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }
      const move = moves[e.key]
      if (!move) return
      e.preventDefault()
      setSelected(index)
      setView(index, (view) => movePhoto(view, photo.size, cell, ...move))
    }

    return (
      <div className="relative w-full h-full group/cell overflow-hidden" style={{ borderRadius: corner }}>
        <button
          type="button"
          onClick={() => setSelected(index)}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={() => { dragRef.current = null }}
          onPointerCancel={() => { dragRef.current = null }}
          onKeyDown={handleKey}
          aria-label={`Photo ${index + 1}. Arrow keys move it in its frame`}
          aria-pressed={isSelected}
          className="block w-full h-full cursor-grab active:cursor-grabbing"
          style={{ touchAction: isSelected ? 'none' : 'auto' }}
        >
          <img
            src={photo.url}
            alt=""
            draggable={false}
            className="w-full h-full object-cover select-none"
            style={{ objectPosition: position, transform: `scale(${zoom})`, transformOrigin: position }}
          />
        </button>
        {isSelected && <div className="absolute inset-0 pointer-events-none border-2 border-indigo-400" style={{ borderRadius: corner }} />}
        <button
          type="button"
          onClick={() => removeCell(index)}
          className="absolute top-1 right-1 dot w-6 h-6 pointer-coarse:w-8 pointer-coarse:h-8 rounded-full bg-black/70 text-white text-xs flex items-center justify-center opacity-0 group-hover/cell:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity hover:bg-red-500/90"
          title="Remove image"
          aria-label={`Remove photo ${index + 1}`}
        >
          ×
        </button>
      </div>
    )
  }

  const renderPreviewCells = (size: Size): ReactNode =>
    layout.cells.map((rect, i) => {
      const { x, y, w, h } = cellPixels(rect, size, gap)
      const corner = Math.min(radius * spacingScale(size), w / 2, h / 2)
      const photo = cells[i]
      return (
        <div key={i} className="absolute" style={{ left: x, top: y, width: w, height: h }}>
          {photo ? renderPhoto(photo, i, { w, h }, corner) : (
            <button
              type="button"
              onClick={() => chooseFiles(i)}
              aria-label={`Add photo ${i + 1}`}
              className="w-full h-full cursor-pointer border-2 border-dashed border-zinc-600 flex items-center justify-center text-zinc-500 text-2xl hover:border-indigo-500 hover:text-indigo-400 transition-colors"
              style={{ borderRadius: corner }}
            >
              +
            </button>
          )}
        </div>
      )
    })

  const renderLayoutThumbnail = (l: CollageLayout): ReactNode => {
    const isActive = layout.id === l.id
    return (
      <div
        className={`relative h-10 rounded border-2 transition-colors overflow-hidden ${isActive ? 'border-indigo-500' : 'border-zinc-600 hover:border-zinc-500'}`}
      >
        {l.cells.map((cell, i) => (
          <div
            key={i}
            className="absolute bg-zinc-500 rounded-sm"
            style={{
              left: `${cell.x * 100 + 4}%`,
              top: `${cell.y * 100 + 4}%`,
              width: `${cell.w * 100 - 8}%`,
              height: `${cell.h * 100 - 8}%`,
            }}
          />
        ))}
      </div>
    )
  }

  const aspectRatio = outputSize.w / outputSize.h

  return (
    <div className="h-dvh flex flex-col overflow-hidden safe-area-top safe-area-x touch-targets">
      <OpenPhotoStatus dragging={dragging} loading={opening} message={message} onDismiss={() => setMessage(null)} />
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="flex items-center gap-1 text-zinc-400 hover:text-indigo-400 transition-colors text-sm"
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back
          </button>
          <h1 className="text-lg font-semibold text-zinc-100">Collage Builder</h1>
        </div>
        <button
          onClick={() => void createCollage()}
          disabled={!canCreate || creating || opening}
          className="px-5 py-2 bg-indigo-500 hover:bg-indigo-600 disabled:bg-zinc-700 disabled:text-zinc-500 text-white font-semibold rounded-lg text-sm transition-colors"
        >
          {creating ? 'Creating…' : 'Create Collage'}
        </button>
      </header>

      {/* Main content */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Preview area */}
        <main className="flex-none lg:flex-1 flex flex-col items-center justify-center gap-3 p-6 lg:min-h-0 [--room:60dvh] lg:[--room:calc(100dvh-14rem)]">
          <div
            ref={previewRef}
            className="relative w-full rounded-lg overflow-hidden shadow-2xl"
            style={{
              backgroundColor: bgColor,
              aspectRatio,
              // Narrow enough that the whole shape fits the height, too
              maxWidth: `min(${aspectRatio >= 1 ? 680 : Math.round(480 * aspectRatio)}px, calc(var(--room) * ${aspectRatio}))`,
            }}
          >
            {shown && renderPreviewCells(shown)}
          </div>
          <div className="w-full max-w-md min-h-9 flex flex-wrap items-center justify-center gap-2">
            {current && selected !== null ? (
              <>
                <label className="flex-1 min-w-40 flex items-center gap-2 text-xs text-zinc-400">
                  Zoom
                  <input
                    type="range"
                    min={1}
                    max={MAX_ZOOM}
                    step={0.05}
                    value={current.view.zoom}
                    aria-valuetext={`${Math.round(current.view.zoom * 100)}%`}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      const zoom = Number(e.target.value)
                      setView(selected, (view) => ({ ...view, zoom }))
                    }}
                    className="flex-1 min-w-0 accent-indigo-500"
                  />
                </label>
                <button type="button" onClick={() => chooseFiles(selected)} className={TOOL_BUTTON}>Replace</button>
                <button type="button" onClick={() => removeCell(selected)} className={TOOL_BUTTON}>Remove</button>
              </>
            ) : canCreate && <p className="text-xs text-zinc-500">Choose a photo to zoom, move or replace it.</p>}
          </div>
          {waiting.length > 0 && (
            <section aria-label="Photos not in the collage" className="w-full max-w-md">
              <p className="text-xs text-zinc-500 mb-1.5">
                {swapTarget === null
                  ? 'These don’t fit this layout. Choose a photo in the collage to swap it with one of them.'
                  : 'These don’t fit this layout. Press one to put it in the collage.'}
              </p>
              <div className="flex gap-2 overflow-x-auto p-1 -m-1">
                {waiting.map((photo, i) => (
                  <button
                    key={photo.id}
                    type="button"
                    disabled={swapTarget === null}
                    onClick={() => { if (swapTarget !== null) setPlacement((prev) => placeWaiting(prev, i, swapTarget)) }}
                    aria-label={`Use waiting photo ${i + 1}`}
                    className="shrink-0 w-12 h-12 rounded-lg overflow-hidden border border-zinc-700 hover:border-indigo-500 disabled:opacity-60 disabled:hover:border-zinc-700"
                  >
                    <img src={photo.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </main>

        {/* Sidebar */}
        <aside className="w-full lg:w-72 border-t lg:border-t-0 lg:border-l border-zinc-800 p-4 lg:overflow-y-auto shrink-0 space-y-6">
          {/* Layout selector */}
          <div>
            <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
              Layout
            </h2>
            <div role="group" aria-label="Layout" className="grid grid-cols-4 gap-2 max-h-52 overflow-y-auto p-1 -m-1">
              {COLLAGE_LAYOUTS.map((l) => (
                <button
                  key={l.id}
                  onClick={() => chooseLayout(l)}
                  className="cursor-pointer"
                  title={l.name}
                  aria-pressed={layout.id === l.id}
                >
                  {renderLayoutThumbnail(l)}
                  <span className="text-[10px] text-zinc-500 mt-0.5 block text-center truncate">
                    {l.name}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Output size */}
          <div>
            <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
              Output Size
            </h2>
            <div role="group" aria-label="Output size" className="grid grid-cols-2 gap-1.5">
              {OUTPUT_SIZES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setOutputSize(s)}
                  aria-pressed={outputSize.id === s.id}
                  className={`px-2 py-1.5 rounded text-xs transition-colors ${
                    outputSize.id === s.id
                      ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/50'
                      : 'bg-zinc-800 text-zinc-400 border border-zinc-700 hover:border-zinc-600'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Gap */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Gap</h2>
              <span className="text-xs text-zinc-500">{gap}px</span>
            </div>
            <input
              type="range"
              aria-label="Gap"
              aria-valuetext={`${gap}px`}
              min={0}
              max={20}
              value={gap}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setGap(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>

          {/* Border Radius */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
                Radius
              </h2>
              <span className="text-xs text-zinc-500">{radius}px</span>
            </div>
            <input
              type="range"
              aria-label="Corner radius"
              aria-valuetext={`${radius}px`}
              min={0}
              max={20}
              value={radius}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setRadius(Number(e.target.value))}
              className="w-full accent-indigo-500"
            />
          </div>

          {/* Background color */}
          <div>
            <h2 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
              Background
            </h2>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Background color"
                value={bgColor}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setBgColor(e.target.value)}
                className="w-8 h-8 rounded cursor-pointer border border-zinc-700"
              />
              <span className="text-xs text-zinc-500 font-mono">{bgColor}</span>
            </div>
          </div>

          {/* Info */}
          <div className="text-xs text-zinc-600 leading-relaxed">
            Photos are cropped to fill their frame. Drag a photo to choose what shows.
            Your collage will be {finalSize.w} × {finalSize.h} px{finalSize.w > outputSize.w ? ', to keep the detail of your photos' : ''}.
          </div>
        </aside>
      </div>
    </div>
  )
}
