import { useRef, useCallback, useEffect, useState, useMemo, useImperativeHandle } from 'react'
import { CropOverlay } from './CropOverlay'
import { INITIAL_EDIT_STATE } from '../constants'
import { ZoomControls } from './ZoomControls'
import { useCanvasGestures } from '../hooks/useCanvasGestures'
import { usePreviewSharpness } from '../hooks/usePreviewSharpness'
import { useThrottledDraw } from '../hooks/useThrottledDraw'
import type { ApplyOptions } from '../hooks/useEditHistory'
import { suggestRetouchSize, toolSize } from '../state/toolSize'
import { announce } from '../utils/announce'
import { magicWandSelect, drawSelectionOverlay } from '../utils/magicWand'
import { hasActiveBeauty, hasActiveReshape, hasActiveMakeup, hasActiveEmotion, hasActiveAge, runBeautyPipeline } from '../utils/beautyPipeline'
import { computeLayout, cropToScreen, enlargementToFit, frameInSource, invert, mapBox, transformPoint, withoutCrop, type OutputSize, type Size } from '../render/layout'
import { useFaceToolsRecovery } from '../hooks/useFaceTools'
import type { FaceLayer } from '../render/faceLayer'
import { BASE_EDIT_KEYS, computeGeometry, getOutputSize, makeStage, needsPixelWorker, renderBase, renderImage, runPixelWorker, type Geometry, type RenderOptions, type RenderResult } from '../render/renderImage'
import { beginHeal, cloneToCanvas, getRetouchedSource, releaseCanvas, releaseRetouched, selectionToEdit, sourceSize, type HealSession } from '../render/retouch'
import { touchedParts, type PhotoPatch } from '../render/touchedParts'
import { waitForPaint } from '../utils/usePrepared'
import { useObjectRemoval } from './useObjectRemoval'
import { RemovalStatus } from './RemovalStatus'
import { MaskGuide } from './MaskGuide'
import { drawOverlays, drawPostEffects, layoutSticker } from '../render/stages'
import { fontStack } from '../render/fonts'
import { isOnText, layoutText } from '../render/textLayout'
import type {
  EditState,
  TextOverlay,
  FaceKeypoint,
  BrushStroke,
  HealOp,
  SelectionCommand,
} from '../types'

/** What the rest of the app can ask of the open photo. */
export interface EditorCanvasHandle {
  /** The finished photo at full quality, without editing guides */
  renderFull: (options?: RenderOptions) => Promise<RenderResult>
  getOutputSize: () => OutputSize | null
  /**
   * A photo without edits, but cropped and turned like the preview, to compare it with.
   * With `size`, the longest side in pixels, it is framed like the finished photo.
   */
  frameLikePreview: (src: string, size?: number) => Promise<HTMLCanvasElement>
  /** Apply an edit to the current wand selection */
  editSelection: (op: SelectionCommand) => void
}

interface EditorCanvasProps {
  handleRef: React.RefObject<EditorCanvasHandle | null>
  /** Kept up to date with the space available for the preview */
  viewportRef: React.RefObject<Size>
  imageSrc: string
  editState: EditState
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  faceKeypoints?: FaceKeypoint[] | null
  /** Goes down when the user undoes something */
  historyIndex: number
  onApplyChange: ((updater: (s: EditState) => EditState, options?: ApplyOptions) => void) | null
  onBeautyProcessingChange?: ((processing: boolean) => void) | null
  /** The photo with this address has been drawn */
  onShown?: (imageSrc: string) => void
}

interface InlineTextEditorProps {
  textOverlays: TextOverlay[] | undefined
  editingTextId: string | null
  /** How much larger than its layout size the photo is shown */
  enlarged: number
  onSave: (value: string) => void
  onCancel: () => void
}

interface CanvasPoint {
  x: number
  y: number
}

interface DragState {
  type: 'text' | 'shape' | 'face-sticker'
  id: string | number
  offsetX: number
  offsetY: number
  /** False until the pointer has clearly moved, so a shaky click is still a click */
  moved: boolean
  /** Where the pointer went down, in screen pixels */
  start: CanvasPoint
  isTouch: boolean
  /** Font size, shape size or sticker scale when a pinch started */
  initSize: number
}

interface PreviewBase {
  canvas: HTMLCanvasElement
  /** Everything it was made from, other than its ratio */
  key: unknown[]
  /** Canvas pixels per layout pixel */
  ratio: number
}

interface LiveHeal {
  op: HealOp
  session: HealSession
}

const VIEW_KEYS: ReadonlySet<string> = new Set(['zoom', 'panX', 'panY'])

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

function untilLoaded(img: HTMLImageElement): Promise<void> {
  return new Promise((resolve, reject) => {
    img.addEventListener('load', () => resolve(), { once: true })
    img.addEventListener('error', () => reject(new Error('The photo could not be opened')), { once: true })
  })
}

let measuring: CanvasRenderingContext2D | null = null

function measureContext(): CanvasRenderingContext2D {
  measuring ??= document.createElement('canvas').getContext('2d')!
  return measuring
}

function differsOnlyInView(a: EditState, b: EditState): boolean {
  return (Object.keys(b) as (keyof EditState)[]).every((key) => a[key] === b[key] || VIEW_KEYS.has(key))
}

/** Enough for the preview of a tightly cropped or zoomed photo on a sharp screen */
const LIVE_HEAL_PIXELS = 12_000_000

/** Longest side the wand looks at. Selections are kept at this size too, so finer would be lost. */
const WAND_SIZE = 2048

/** A stroke this young when a second finger lands was the start of a pinch */
const ACCIDENTAL_STROKE_MS = 400

function InlineTextEditor({ textOverlays, editingTextId, enlarged, onSave, onCancel }: InlineTextEditorProps) {
  const t = textOverlays?.find((o) => String(o.id) === editingTextId)
  if (!t) return null
  const fontSize = (t.fontSize ?? 32) * enlarged
  return (
    <div
      className="absolute z-30"
      style={{
        left: `${(t.x ?? 0.5) * 100}%`,
        top: `${(t.y ?? 0.5) * 100}%`,
        transform: `translate(-50%, -50%)${t.rotation ? ` rotate(${t.rotation}deg)` : ''}`,
      }}
    >
      <textarea
        autoFocus
        rows={(t.text || 'Text').split('\n').length}
        title="Enter to finish, Shift+Enter for a new line. Empty it to delete the text."
        aria-label="Text on the photo"
        defaultValue={t.text || 'Text'}
        onFocus={(e: React.FocusEvent<HTMLTextAreaElement>) => { if (e.target.value === 'Text') e.target.select() }}
        onBlur={(e: React.FocusEvent<HTMLTextAreaElement>) => onSave(e.target.value.trim())}
        onKeyDown={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) e.currentTarget.blur()
          if (e.key === 'Escape') onCancel()
        }}
        className="bg-black/60 backdrop-blur-sm border-2 border-indigo-500 rounded-lg px-3 py-1.5 text-center outline-none resize-none block shadow-lg shadow-indigo-500/20"
        style={{
          color: t.color ?? '#ffffff',
          fontSize: `${Math.min(fontSize, 48)}px`,
          fontFamily: fontStack(t.fontFamily),
          fontWeight: t.fontWeight === 'bold' ? 'bold' : 'normal',
          fontStyle: t.fontStyle === 'italic' ? 'italic' : 'normal',
          minWidth: '80px',
          caretColor: '#818cf8',
        }}
      />
    </div>
  )
}

export function EditorCanvas({ imageSrc, editState: latestEdits, canvasRef, handleRef, viewportRef, faceKeypoints, historyIndex, onApplyChange, onBeautyProcessingChange, onShown }: EditorCanvasProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const photoRef = useRef<HTMLDivElement>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const [loadCount, setLoadCount] = useState<number>(0)
  const currentStrokeRef = useRef<BrushStroke | null>(null)
  const [containerSize, setContainerSize] = useState<{ w: number; h: number } | null>(null)
  const [healCursor, setHealCursor] = useState<CanvasPoint | null>(null)
  const liveHealRef = useRef<LiveHeal | null>(null)
  const [pickerBadge, setPickerBadge] = useState<{ x: number; y: number; color: string } | null>(null)
  const draggingRef = useRef<DragState | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  /** What a touch will do if it ends without becoming a pinch */
  const pendingTapRef = useRef<(() => void) | null>(null)
  const redrawRef = useRef<(() => void) | null>(null)
  const geometryRef = useRef<Geometry | null>(null)
  const failuresRef = useRef<number>(0)
  const [previewFailed, setPreviewFailed] = useState<boolean>(false)
  const gestureRef = useRef<number>(0)
  const pickerTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** Colour-graded photo without overlays; rebuilt only when something under them changes */
  const baseRef = useRef<PreviewBase | null>(null)
  /** The next base, still being worked on by the pixel worker */
  const pendingBaseRef = useRef<PreviewBase | null>(null)

  // Zooming and panning only move the finished preview, so they must not redraw it
  const drawnEditsRef = useRef<EditState>(latestEdits)
  if (!differsOnlyInView(drawnEditsRef.current, latestEdits)) drawnEditsRef.current = latestEdits
  const editState = drawnEditsRef.current
  const { zoom, panX, panY } = latestEdits

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      if (width > 0 && height > 0) {
        setContainerSize({ w: width, h: height })
        viewportRef.current = { w: width, h: height }
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [viewportRef])

  const {
    cropRatio, textOverlays, shapeOverlays, layerVisibility,
    drawingMode: mode, brushColor, brushOpacity, healSource,
    selectionMask, selectionSize, wandTolerance, resize, retouch, retouchSize,
    beauty, faceReshape, makeup, emotion, ageTransform, faceStickers, brushStrokes,
  } = editState

  /** The whole photo is shown with the crop frame over it; otherwise the finished crop is */
  const cropping = mode === 'crop' && cropRatio !== 'original'
  const drawingMode = mode === 'crop' ? null : mode
  const brushSize = toolSize(editState)
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null)
  const enlarged = useMemo(() => {
    if (!imageDims || !containerSize) return 1
    return enlargementToFit(computeLayout(imageDims, cropping ? withoutCrop(editState) : editState, containerSize), containerSize)
  }, [imageDims, containerSize, cropping, editState])
  const sharpness = usePreviewSharpness(zoom * enlarged, redrawRef)

  const cropMatrix = useMemo(() => cropToScreen(editState), [editState])
  const cropOverlayRegion = useMemo(() => {
    if (!cropping || !imageDims || !containerSize) return null
    const { crop } = computeLayout(imageDims, editState, containerSize)
    return mapBox(cropMatrix, { x: crop.x / imageDims.w, y: crop.y / imageDims.h, w: crop.w / imageDims.w, h: crop.h / imageDims.h })
  }, [cropping, imageDims, containerSize, editState, cropMatrix])

  const keptArea = useMemo(() => {
    const { perspective: p } = editState
    if (!cropping || !imageDims || !containerSize || !p.fill || (!p.horizontal && !p.vertical && !p.rotation)) return null
    return frameInSource(computeLayout(imageDims, editState, containerSize), editState, imageDims).map((corner) => transformPoint(cropMatrix, corner))
  }, [cropping, imageDims, containerSize, editState, cropMatrix])

  const handleCropChange = useCallback((region: { x: number; y: number; w: number; h: number }) => {
    if (!onApplyChange) return
    onApplyChange((s) => ({
      ...s,
      customCrop: mapBox(invert(cropMatrix), region),
      cropRatio: s.cropRatio === 'original' ? 'custom' : s.cropRatio,
    }), { coalesce: `crop-${gestureRef.current}` })
  }, [onApplyChange, cropMatrix])

  // Text, stickers and effects are hidden behind the crop frame, so adding one ends cropping
  const onTop = [textOverlays, shapeOverlays, faceStickers, editState.masks, editState.frame, editState.mirrorEffect,
    editState.dateStamp, editState.effectOverlay, editState.lightLeak, editState.colorSplash]
  const onTopRef = useRef<unknown[]>(onTop)
  useEffect(() => {
    const changed = onTop.some((v, k) => v !== onTopRef.current[k])
    onTopRef.current = onTop
    if (cropping && changed) onApplyChange?.((s) => ({ ...s, drawingMode: null }))
  })

  const beautyResultRef = useRef<FaceLayer[] | null>(null)
  const beautyRunIdRef = useRef<number>(0)
  const beautyJobRef = useRef<Promise<void> | null>(null)
  const loadedSrcRef = useRef<string | null>(null)

  /** Preview position (0-1) → photo position (0-1) */
  const toSource = useCallback((p: CanvasPoint): CanvasPoint => {
    const g = geometryRef.current
    if (!g) return p
    const s = transformPoint(invert(g.toLayout), { x: p.x * g.layout.width, y: p.y * g.layout.height })
    return { x: s.x / g.source.w, y: s.y / g.source.h }
  }, [])

  const removal = useObjectRemoval({ imageRef, geometryRef, redrawRef, imageSrc, editState, zoom: zoom * enlarged, historyIndex, onApplyChange })
  const { drawPainted, removeSelection } = removal

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const img = imageRef.current
    if (!canvas || !img || !img.complete || !img.naturalWidth || !containerSize) return

    const live = liveHealRef.current
    const photo = live ? live.session.canvas : getRetouchedSource(img, retouch)
    const shown = cropping ? withoutCrop(editState) : editState
    const geometry = computeGeometry(sourceSize(img), shown, containerSize)
    geometryRef.current = geometry
    const { layout } = geometry
    const screenRatio = window.devicePixelRatio || 1
    const usesWorker = needsPixelWorker(editState)
    if (!usesWorker) pendingBaseRef.current = null

    const key: unknown[] = [
      img.src, photo, live?.op.points.length ?? 0, beautyResultRef.current, screenRatio, containerSize,
      ...BASE_EDIT_KEYS.map((k) => shown[k]),
    ]
    const isCurrent = (base: PreviewBase | null, ratio?: number): boolean =>
      !!base && key.every((v, i) => v === base.key[i]) && (ratio === undefined || base.ratio === ratio)
    const ratio = sharpness.choose(layout, screenRatio, usesWorker, !isCurrent(pendingBaseRef.current ?? baseRef.current))

    if (!isCurrent(baseRef.current, ratio) && !pendingBaseRef.current) {
      // The pixel worker takes a moment. Until it is done, the last picture stays on screen.
      const shownBase = baseRef.current
      const inBackground = usesWorker && !!shownBase
        && Math.abs(shownBase.canvas.width / shownBase.ratio - layout.width) < 2
        && Math.abs(shownBase.canvas.height / shownBase.ratio - layout.height) < 2
      const base: PreviewBase = {
        canvas: (!inBackground && shownBase?.canvas) || document.createElement('canvas'), key, ratio,
      }
      if (!inBackground) baseRef.current = base
      const start = performance.now()
      let drawn = true
      try {
        const patches: PhotoPatch[] = []
        const size = geometry.source
        if (retouch?.length) patches.push({ source: getRetouchedSource(img, retouch), parts: touchedParts(retouch, size) })
        if (live) patches.push({ source: live.session.canvas, parts: touchedParts([live.op], size, true) })
        renderBase(base.canvas, img, beautyResultRef.current, geometry, shown, ratio, patches)
        failuresRef.current = 0
        setPreviewFailed(false)
      } catch (err) {
        console.warn('[Preview]', err)
        drawn = false
        // Don't keep the ungraded photo. A lost graphics context usually recovers on the next try.
        baseRef.current = { ...base, key: [] }
        if (++failuresRef.current < 3) requestAnimationFrame(() => redrawRef.current?.())
        else setPreviewFailed(true)
      }
      sharpness.measure('base', start, performance.now())
      if (drawn && usesWorker) {
        pendingBaseRef.current = base
        runPixelWorker(base.canvas, editState, ratio)
          .then((pixels) => {
            if (pendingBaseRef.current === base) base.canvas.getContext('2d')!.putImageData(pixels, 0, 0)
          })
          .catch((err) => console.warn('[Preview]', err))
          .finally(() => {
            // No longer wanted: the effect was removed or another photo was opened
            if (pendingBaseRef.current !== base) return
            pendingBaseRef.current = null
            if (baseRef.current && baseRef.current !== base) releaseCanvas(baseRef.current.canvas)
            baseRef.current = base
            sharpness.keep()
            redrawRef.current?.()
          })
      }
    }

    const overlaysStart = performance.now()
    const base = baseRef.current!.canvas
    canvas.width = base.width
    canvas.height = base.height
    // The Resize tool only changes the proportions here; exports use the exact size.
    const resized = !cropping && resize && resize.width > 0 && resize.height > 0
    const fit = resized ? Math.min(layout.width / resize.width, layout.height / resize.height) : 1
    canvas.style.width = `${(resized ? resize.width * fit : layout.width) * enlarged}px`
    canvas.style.height = `${(resized ? resize.height * fit : layout.height) * enlarged}px`
    canvas.dataset.enlarged = String(enlarged)

    const ctx = canvas.getContext('2d')!
    ctx.drawImage(base, 0, 0)
    if (loadedSrcRef.current === imageSrc) onShown?.(imageSrc)
    if (cropping) {
      sharpness.measure('overlays', overlaysStart, performance.now())
      return
    }
    const stage = makeStage(canvas, geometry, editState, faceKeypoints)
    drawPostEffects(stage)
    drawOverlays(stage, currentStrokeRef.current)

    // Editing guides below are never part of an export.
    if (drawingMode === 'heal') {
      const radius = brushSize * 0.5
      const at = (p: CanvasPoint): CanvasPoint => ({ x: p.x * layout.width, y: p.y * layout.height })
      const circle = (p: CanvasPoint, color: string, dash: number[]): void => {
        ctx.strokeStyle = color
        ctx.setLineDash(dash)
        ctx.beginPath()
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.save()
      ctx.lineWidth = 1.5
      if (healSource) {
        const p = at(healSource)
        circle(p, 'rgba(0, 255, 255, 0.8)', [])
        const arm = Math.max(8, radius)
        ctx.beginPath()
        ctx.moveTo(p.x - arm, p.y)
        ctx.lineTo(p.x + arm, p.y)
        ctx.moveTo(p.x, p.y - arm)
        ctx.lineTo(p.x, p.y + arm)
        ctx.stroke()
      }
      if (healCursor) circle(at(healCursor), 'rgba(255, 255, 0, 0.8)', [4, 4])
      if (healCursor && live) {
        const cursor = toSource(healCursor)
        const { source, toLayout } = geometry
        const from = transformPoint(toLayout, {
          x: (cursor.x + live.op.dx) * source.w,
          y: (cursor.y + live.op.dy) * source.h,
        })
        circle(from, 'rgba(0, 255, 255, 0.6)', [3, 3])
        const to = at(healCursor)
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
        ctx.stroke()
      }
      ctx.restore()
    }

    drawPainted(ctx, geometry)

    if (selectionMask && selectionSize && drawingMode === 'wand') {
      ctx.save()
      ctx.scale(layout.width / selectionSize.w, layout.height / selectionSize.h)
      drawSelectionOverlay(ctx, new Uint8Array(selectionMask), selectionSize.w, selectionSize.h)
      ctx.restore()
    }
    sharpness.measure('overlays', overlaysStart, performance.now())
  }, [editState, retouch, resize, cropping, drawingMode, brushSize, healSource, healCursor, selectionMask, selectionSize, containerSize, enlarged, faceKeypoints, canvasRef, toSource, drawPainted, sharpness, imageSrc, onShown])

  const throttledDraw = useThrottledDraw(drawCanvas, 32)

  const needsRetouchSize = retouchSize === null && (drawingMode === 'heal' || drawingMode === 'remove')
  useEffect(() => {
    if (!needsRetouchSize || !imageDims || !containerSize) return
    onApplyChange?.((s) => ({ ...s, retouchSize: suggestRetouchSize(computeLayout(imageDims, s, containerSize)) }))
  }, [needsRetouchSize, imageDims, containerSize, onApplyChange])

  useEffect(() => { redrawRef.current = throttledDraw }, [throttledDraw])

  const handleImageLoad = useCallback(() => {
    const img = imageRef.current
    if (img) setImageDims({ w: img.naturalWidth, h: img.naturalHeight })
    loadedSrcRef.current = imageSrc
    setLoadedSrc(imageSrc)
    setLoadCount((n) => n + 1)
    beautyResultRef.current = null
    beautyRunIdRef.current++
    // The last photo must not stay up while the pixel worker is busy with this one
    baseRef.current = null
    pendingBaseRef.current = null
    throttledDraw()
  }, [throttledDraw, imageSrc])

  useEffect(() => {
    throttledDraw()
  }, [throttledDraw, imageSrc])

  const hasBeautyEffect = hasActiveBeauty(beauty) || hasActiveReshape(faceReshape) || hasActiveMakeup(makeup) || hasActiveEmotion(emotion) || hasActiveAge(ageTransform)
  const [beautyProcessing, setBeautyProcessing] = useState<boolean>(false)
  const faceToolsRecovery = useFaceToolsRecovery()

  useEffect(() => {
    onBeautyProcessingChange?.(beautyProcessing)
  }, [beautyProcessing, onBeautyProcessingChange])

  useEffect(() => {
    if (!hasBeautyEffect) {
      const hadResult = beautyResultRef.current !== null
      beautyResultRef.current = null
      beautyRunIdRef.current++
      setBeautyProcessing(false)
      if (hadResult) redrawRef.current?.()
      return
    }

    const myRunId = ++beautyRunIdRef.current
    setBeautyProcessing(true)

    let cancelled = false
    beautyJobRef.current = (async () => {
      const img = imageRef.current
      if (!img || !img.complete || img.naturalWidth === 0) {
        if (!cancelled) setBeautyProcessing(false)
        return
      }

      try {
        await new Promise<void>(r => setTimeout(r, 0))
        if (cancelled) return

        const result = await runBeautyPipeline(getRetouchedSource(img, retouch), imageSrc, beauty, faceReshape, makeup, emotion, ageTransform)

        if (cancelled || beautyRunIdRef.current !== myRunId) return

        beautyResultRef.current = result
        redrawRef.current?.()
      } catch {
        // The face model could not run; the face panels say so and it is tried again on the next change
      } finally {
        if (!cancelled && beautyRunIdRef.current === myRunId) {
          setBeautyProcessing(false)
        }
      }
    })()

    return () => { cancelled = true }
  }, [hasBeautyEffect, beauty, faceReshape, makeup, emotion, ageTransform, retouch, imageSrc, loadCount, faceToolsRecovery])

  // A large photo takes about 100 MB per copy, which browsers are slow to give back by themselves
  useEffect(() => () => {
    releaseRetouched()
    if (baseRef.current) releaseCanvas(baseRef.current.canvas)
    baseRef.current = null
    pendingBaseRef.current = null
    liveHealRef.current?.session.close()
    liveHealRef.current = null
  }, [imageSrc])

  useImperativeHandle(handleRef, () => ({
    renderFull: async (options) => {
      const img = imageRef.current
      // After an AI tool, the picture element still holds the old photo for a moment
      if (img && loadedSrcRef.current !== imageSrc) {
        await untilLoaded(img)
        // The face effects start once the page has been updated
        await waitForPaint()
      }
      await beautyJobRef.current
      if (!img?.naturalWidth || !containerSize) throw new Error('The photo is still loading')
      return renderImage({ source: img, edits: editState, viewport: containerSize, beauty: beautyResultRef.current, faceKeypoints, options })
    },
    getOutputSize: () => {
      const img = imageRef.current
      return img?.naturalWidth && containerSize ? getOutputSize(sourceSize(img), editState, containerSize) : null
    },
    frameLikePreview: async (src, size) => {
      if (!containerSize) throw new Error('The photo is still loading')
      const img = new Image()
      img.src = src
      await img.decode()
      const wholePhoto = cropping && !size
      const { rotation, flipH, flipV, customCrop, perspective } = wholePhoto ? withoutCrop(editState) : editState
      const framing: EditState = { ...INITIAL_EDIT_STATE, rotation, flipH, flipV, customCrop, perspective, cropRatio: wholePhoto ? 'original' : cropRatio }
      const canvas = document.createElement('canvas')
      const geometry = computeGeometry(sourceSize(img), framing, containerSize)
      const { width, height, scale } = geometry.layout
      const ratio = size ? Math.min(size / Math.max(width, height), 1 / scale) : window.devicePixelRatio || 1
      renderBase(canvas, img, null, geometry, framing, ratio)
      return canvas
    },
    editSelection: (op) => {
      if (op === 'remove') {
        removeSelection()
        return
      }
      const g = geometryRef.current
      if (!g || !selectionMask || !selectionSize) return
      const edit = selectionToEdit(op, selectionMask, selectionSize, { w: g.layout.width, h: g.layout.height }, g.toLayout, g.source)
      onApplyChange?.((s) => ({
        ...s,
        retouch: [...(s.retouch || []), edit],
        ...(op === 'erase' ? { selectionMask: null, selectionSize: null } : {}),
      }))
    },
  }), [imageSrc, editState, cropping, cropRatio, containerSize, faceKeypoints, selectionMask, selectionSize, onApplyChange, removeSelection])

  /** Screen position → preview position (0-1) */
  const toCanvas = useCallback((at: CanvasPoint): CanvasPoint | null => {
    const rect = canvasRef.current?.getBoundingClientRect()
    return rect ? { x: (at.x - rect.left) / rect.width, y: (at.y - rect.top) / rect.height } : null
  }, [canvasRef])

  const startHeal = useCallback((pt: CanvasPoint) => {
    const g = geometryRef.current
    const img = imageRef.current
    if (!g || !img || !healSource) return
    const start = toSource(pt)
    const from = toSource(healSource)
    const op: HealOp = {
      type: 'heal',
      points: [start],
      dx: from.x - start.x,
      dy: from.y - start.y,
      radius: (brushSize * 0.5) / g.layout.scale / g.source.w,
    }
    // Painting on a copy no bigger than the preview keeps large photos smooth. The
    // stroke is replayed at full size when it ends.
    const scale = g.layout.scale * sharpness.current()
    const session = beginHeal(cloneToCanvas(getRetouchedSource(img, retouch), { scale, maxPixels: LIVE_HEAL_PIXELS }), op)
    session.dab(start)
    liveHealRef.current = { op, session }
  }, [healSource, brushSize, retouch, toSource, sharpness])

  const continueHeal = useCallback((pt: CanvasPoint) => {
    const live = liveHealRef.current
    if (!live) return
    const p = toSource(pt)
    live.op.points.push(p)
    live.session.dab(p)
    throttledDraw()
  }, [toSource, throttledDraw])

  const finishHeal = useCallback(() => {
    const live = liveHealRef.current
    if (!live) return
    liveHealRef.current = null
    live.session.close()
    onApplyChange?.((s) => ({ ...s, retouch: [...(s.retouch || []), live.op] }))
  }, [onApplyChange])

  const selectWithWand = useCallback((pt: CanvasPoint) => {
    // Read the photo itself, not the preview with its text and selection tint.
    const base = baseRef.current?.canvas
    if (!base) return
    const fit = Math.min(1, WAND_SIZE / Math.max(base.width, base.height))
    const photo = fit < 1 ? cloneToCanvas(base, { scale: fit }) : base
    const size = { w: photo.width, h: photo.height }
    const pixels = photo.getContext('2d')!.getImageData(0, 0, size.w, size.h)
    const mask = magicWandSelect(pixels, Math.floor(pt.x * size.w), Math.floor(pt.y * size.h), wandTolerance ?? 32, true)
    onApplyChange?.((s) => ({ ...s, selectionMask: mask.buffer, selectionSize: size }))
  }, [wandTolerance, onApplyChange])

  const hitTestOverlay = useCallback((pt: CanvasPoint): Pick<DragState, 'type' | 'id' | 'offsetX' | 'offsetY'> | null => {
    const g = geometryRef.current
    if (!g) return null
    const { width: displayW, height: displayH } = g.layout

    if (textOverlays?.length) {
      for (let i = textOverlays.length - 1; i >= 0; i--) {
        const t = textOverlays[i]
        if (layerVisibility?.[t.id] === false) continue
        const tx = t.x ?? 0.5
        const ty = t.y ?? 0.5
        const block = layoutText(measureContext(), t, displayW, displayH)
        if (isOnText(block, t.rotation ?? 0, { x: (pt.x - tx) * displayW, y: (pt.y - ty) * displayH })) {
          return { type: 'text', id: t.id, offsetX: pt.x - tx, offsetY: pt.y - ty }
        }
      }
    }

    if (shapeOverlays?.length) {
      for (let i = shapeOverlays.length - 1; i >= 0; i--) {
        const s = shapeOverlays[i]
        if (layerVisibility?.[s.id] === false) continue
        const sx = s.x ?? 0.5
        const sy = s.y ?? 0.5
        const size = (s.size ?? 40) / displayW
        const hitR = Math.max(size, 30 / displayW)
        if (Math.abs(pt.x - sx) < hitR && Math.abs(pt.y - sy) < (hitR * displayW) / displayH) {
          return { type: 'shape', id: s.id, offsetX: pt.x - sx, offsetY: pt.y - sy }
        }
      }
    }

    for (let i = (faceStickers?.length ?? 0) - 1; i >= 0; i--) {
      const at = layoutSticker(faceStickers[i], faceKeypoints, g.source, g.layout, g.toLayout)
      const x = at.x / displayW
      const y = at.y / displayH
      const reach = Math.max(at.size * 0.6, 30)
      if (Math.abs(pt.x - x) < reach / displayW && Math.abs(pt.y - y) < reach / displayH) {
        return { type: 'face-sticker', id: faceStickers[i].id, offsetX: pt.x - x, offsetY: pt.y - y }
      }
    }

    return null
  }, [textOverlays, shapeOverlays, layerVisibility, faceStickers, faceKeypoints])

  const pickColor = useCallback((pt: CanvasPoint) => {
    const canvas = canvasRef.current
    if (!canvas || pt.x < 0 || pt.y < 0 || pt.x >= 1 || pt.y >= 1) return
    const pixel = canvas.getContext('2d')!.getImageData(Math.floor(pt.x * canvas.width), Math.floor(pt.y * canvas.height), 1, 1).data
    const hex = '#' + [pixel[0], pixel[1], pixel[2]].map(c => c.toString(16).padStart(2, '0')).join('')
    navigator.clipboard?.writeText(hex).catch(() => {})
    onApplyChange?.((s) => ({ ...s, pickedColor: hex }))
    setPickerBadge({ x: pt.x * canvas.offsetWidth, y: pt.y * canvas.offsetHeight, color: hex })
    clearTimeout(pickerTimerRef.current)
    pickerTimerRef.current = setTimeout(() => setPickerBadge(null), 2000)
  }, [canvasRef, onApplyChange])

  const updateDragged = useCallback((d: DragState, change: { x: number; y: number } | { size: number }) => {
    const options = { coalesce: `drag-${gestureRef.current}` }
    onApplyChange?.((s) => {
      if (d.type === 'text') {
        const patch = 'size' in change ? { fontSize: Math.round(clamp(change.size, 12, 200)) } : change
        return { ...s, textOverlays: s.textOverlays.map((item) => (item.id === d.id ? { ...item, ...patch } : item)) }
      }
      if (d.type === 'shape') {
        const patch = 'size' in change ? { size: Math.round(clamp(change.size, 10, 300)) } : change
        return { ...s, shapeOverlays: s.shapeOverlays.map((item) => (item.id === d.id ? { ...item, ...patch } : item)) }
      }
      const patch = 'size' in change ? { scale: clamp(change.size, 0.2, 4) } : { photoPosition: toSource(change), manualX: undefined, manualY: undefined }
      return { ...s, faceStickers: s.faceStickers.map((item) => (item.id === d.id ? { ...item, ...patch } : item)) }
    }, options)
  }, [onApplyChange, toSource])

  const sizeOfDragged = (d: DragState): number => {
    if (d.type === 'text') return textOverlays.find((o) => o.id === d.id)?.fontSize ?? 32
    if (d.type === 'shape') return shapeOverlays.find((o) => o.id === d.id)?.size ?? 40
    return faceStickers.find((o) => o.id === d.id)?.scale ?? 1
  }

  const finishStroke = useCallback(() => {
    const stroke = currentStrokeRef.current
    if (!stroke) return
    currentStrokeRef.current = null
    if (stroke.tool === 'eraser' && !brushStrokes?.some((s) => s.tool !== 'eraser')) {
      announce('There are no drawings to erase')
      return
    }
    onApplyChange?.((s) => ({ ...s, brushStrokes: [...(s.brushStrokes || []), stroke] }))
  }, [onApplyChange, brushStrokes])

  const handlePress = (at: CanvasPoint, isTouch: boolean): boolean => {
    const pt = toCanvas(at)
    if (!pt) return false

    const tap = drawingMode === 'picker' ? () => pickColor(pt)
      : drawingMode === 'wand' ? () => selectWithWand(pt)
        : drawingMode === 'heal' && !healSource ? () => onApplyChange?.((s) => ({ ...s, healSource: pt }))
          : null
    if (tap) {
      // A finger may still turn out to be the first of a pinch
      if (isTouch) pendingTapRef.current = tap
      else tap()
      return true
    }
    if (drawingMode === 'heal') {
      setHealCursor(pt)
      startHeal(pt)
      return true
    }
    if (drawingMode === 'remove') {
      removal.begin(toSource(pt))
      return true
    }
    if (drawingMode) {
      currentStrokeRef.current = {
        points: [pt],
        color: drawingMode === 'eraser' ? '#000000' : brushColor,
        size: brushSize,
        opacity: brushOpacity,
        tool: drawingMode,
      }
      throttledDraw()
      return true
    }
    // While cropping, text and stickers are hidden, so they must not catch a drag
    const hit = cropping ? null : hitTestOverlay(pt)
    if (!hit) return false
    draggingRef.current = { ...hit, moved: false, start: at, isTouch, initSize: 0 }
    return true
  }

  const handleDrag = (at: CanvasPoint): void => {
    const pt = toCanvas(at)
    if (!pt) return
    if (removal.isPainting()) {
      removal.extend(toSource(pt))
    } else if (liveHealRef.current) {
      setHealCursor(pt)
      continueHeal(pt)
    } else if (currentStrokeRef.current) {
      currentStrokeRef.current = {
        ...currentStrokeRef.current,
        points: [...currentStrokeRef.current.points, pt],
      }
      throttledDraw()
    } else if (draggingRef.current) {
      const d = draggingRef.current
      if (!d.moved && Math.hypot(at.x - d.start.x, at.y - d.start.y) < (d.isTouch ? 8 : 3)) return
      d.moved = true
      updateDragged(d, { x: clamp(pt.x - d.offsetX, 0, 1), y: clamp(pt.y - d.offsetY, 0, 1) })
    }
  }

  const handleRelease = (cancelled: boolean): void => {
    const tap = pendingTapRef.current
    pendingTapRef.current = null
    if (tap && !cancelled) tap()
    const d = draggingRef.current
    draggingRef.current = null
    if (d?.type === 'text' && !d.moved && !cancelled) setEditingTextId(String(d.id))
    // A removal has nothing to keep yet, and starting it by accident would be slow
    if (cancelled) removal.abandon()
    else removal.finish()
    // A stroke the system interrupts is kept: undo removes it, but nothing could bring it back
    finishHeal()
    finishStroke()
  }

  const handlePinchStart = (heldMs: number): boolean => {
    pendingTapRef.current = null
    const d = draggingRef.current
    if (d) {
      d.moved = true
      d.initSize = sizeOfDragged(d)
      return true
    }
    removal.abandon()
    if (heldMs < ACCIDENTAL_STROKE_MS) {
      currentStrokeRef.current = null
      liveHealRef.current?.session.close()
      liveHealRef.current = null
      throttledDraw()
    } else {
      finishHeal()
      finishStroke()
    }
    return false
  }

  const { zoomBy, fit, panState, pointerProps } = useCanvasGestures(containerRef, photoRef, {
    onPress: handlePress,
    onDrag: handleDrag,
    onRelease: handleRelease,
    onPinchStart: handlePinchStart,
    onPinch: (scale) => {
      if (draggingRef.current) updateDragged(draggingRef.current, { size: draggingRef.current.initSize * scale })
    },
    onChangeView: (change) => onApplyChange?.((s) => ({ ...s, ...change({ zoom: s.zoom, panX: s.panX, panY: s.panY }) })),
  })

  const handlePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>): void => {
    // Everything done until all fingers are up is one undo step
    if (e.isPrimary) gestureRef.current++
    pointerProps.onPointerDownCapture(e)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    pointerProps.onPointerMove(e)
    if (drawingMode === 'heal' && !liveHealRef.current && e.pointerType !== 'touch') setHealCursor(toCanvas({ x: e.clientX, y: e.clientY }))
  }

  const handlePointerLeave = (): void => {
    pointerProps.onPointerLeave()
    if (drawingMode === 'heal') setHealCursor(null)
  }

  const cursor = panState === 'moving' ? 'grabbing'
    : panState === 'ready' ? 'grab'
      : drawingMode === 'remove' ? removal.cursor
        : drawingMode === 'heal' && healSource ? 'cell'
        : drawingMode ? 'crosshair'
          : zoom > 1 ? 'grab' : 'default'

  return (
    <div
      ref={containerRef}
      role="main"
      aria-label="Photo"
      className="min-w-0 flex-1 min-h-0 relative bg-zinc-900/50 lg:rounded-xl p-2 pb-[calc(72px+env(safe-area-inset-bottom,0px))] lg:p-4 lg:pb-4 overflow-hidden flex items-center justify-center touch-none select-none"
      {...pointerProps}
      onPointerDownCapture={handlePointerDownCapture}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onDoubleClick={(e: React.MouseEvent) => {
        if (!drawingMode && !(e.target as Element).closest('button, input, textarea')) fit()
      }}
      style={{ cursor }}
    >
      {previewFailed && (
        <p role="alert" className="absolute top-2 z-20 px-3 py-1.5 bg-red-900/90 text-red-100 text-xs rounded-lg">
          Your colour edits can&apos;t be shown right now because the graphics card stopped responding. They are safe. Reload the page to see them.
        </p>
      )}
      <RemovalStatus job={removal.job} onCancel={removal.cancel} onDismiss={removal.dismiss} />
      {loadedSrc !== imageSrc && (
        <div className="absolute inset-0 flex items-center justify-center z-10">
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-3 rounded-xl bg-zinc-800 animate-pulse" />
            <div className="animate-spin w-6 h-6 border-2 border-zinc-600 border-t-indigo-500 rounded-full mx-auto mb-2" />
            <p className="text-xs text-zinc-500">Preparing canvas...</p>
          </div>
        </div>
      )}
      <div
        ref={photoRef}
        className="relative photo-stage"
        style={{
          transform: `scale(${zoom}) translate(${panX}px, ${panY}px)`,
          opacity: loadedSrc === imageSrc ? 1 : 0,
          transition: 'opacity 0.2s ease-in',
        }}
      >
        <img
          ref={imageRef}
          src={imageSrc}
          alt="Edit"
          className="hidden"
          onLoad={handleImageLoad}
        />
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="Your photo with your edits"
          className="rounded-lg shadow-2xl block"
          style={{ background: '#1a1a1a' }}
        />
        {beautyProcessing && (
          <div className="absolute inset-0 z-30 flex items-end justify-center pointer-events-none rounded-lg">
            <div className="flex items-center gap-2 px-3 py-1.5 mb-3 rounded-full bg-black/60 backdrop-blur-sm">
              <div className="w-3.5 h-3.5 border-2 border-zinc-500 border-t-indigo-400 rounded-full animate-spin" />
              <span className="text-[10px] text-zinc-300 font-medium">Processing beauty...</span>
            </div>
          </div>
        )}
        {pickerBadge && (
          <div
            className="absolute z-20 pointer-events-none flex items-center gap-1.5 rounded-full px-2.5 py-1 shadow-lg border border-zinc-600 text-xs font-mono animate-fade-in"
            style={{
              left: pickerBadge.x + 12,
              top: pickerBadge.y - 36,
              background: '#1a1a1a',
              color: '#e4e4e7',
            }}
          >
            <span
              className="inline-block w-4 h-4 rounded-full border border-zinc-500"
              style={{ background: pickerBadge.color }}
            />
            {pickerBadge.color}
          </div>
        )}
        {editingTextId && (
          <InlineTextEditor
            textOverlays={textOverlays}
            editingTextId={editingTextId}
            enlarged={enlarged}
            onSave={(val: string) => {
              onApplyChange?.((s) => ({
                ...s,
                textOverlays: val
                  ? s.textOverlays.map((item) => (String(item.id) === editingTextId ? { ...item, text: val } : item))
                  : s.textOverlays.filter((item) => String(item.id) !== editingTextId),
              }))
              if (!val) announce('Text deleted')
              setEditingTextId(null)
            }}
            onCancel={() => setEditingTextId(null)}
          />
        )}
        {!mode && <MaskGuide masks={editState.masks} zoom={zoom} onApplyChange={onApplyChange} />}
        <CropOverlay
          cropRegion={cropOverlayRegion!}
          onCropChange={handleCropChange}
          isActive={cropping}
          cropRatio={cropRatio}
          keptArea={keptArea}
        />
      </div>
      {cropping && (
        <button
          type="button"
          onClick={() => onApplyChange?.((s) => ({ ...s, drawingMode: null }))}
          className="absolute z-20 top-2 left-1/2 -translate-x-1/2 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-500 hover:bg-indigo-400 text-zinc-900 shadow-lg transition-colors"
        >
          Done cropping
        </button>
      )}
      <ZoomControls view={{ zoom, panX, panY }} onZoom={(factor) => zoomBy(factor, null)} onFit={fit} />
    </div>
  )
}
