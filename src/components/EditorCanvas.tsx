import { useRef, useCallback, useEffect, useState, useMemo, useImperativeHandle } from 'react'
import { getCropRegion } from '../utils/cropUtils'
import { CropOverlay } from './CropOverlay'
import { useThrottledDraw } from '../hooks/useThrottledDraw'
import type { ApplyOptions } from '../hooks/useEditHistory'
import { magicWandSelect, drawSelectionOverlay } from '../utils/magicWand'
import { hasActiveBeauty, hasActiveReshape, hasActiveMakeup, hasActiveEmotion, hasActiveAge, invalidateFaceCache, runBeautyPipeline } from '../utils/beautyPipeline'
import { invert, transformPoint, type OutputSize, type Size } from '../render/layout'
import { BASE_EDIT_KEYS, computeGeometry, getOutputSize, makeStage, needsPixelWorker, renderBase, renderImage, runPixelWorker, type Geometry, type RenderResult } from '../render/renderImage'
import { beginHeal, cloneToCanvas, getRetouchedSource, selectionToEdit, sourceSize, type HealSession } from '../render/retouch'
import { useObjectRemoval } from './useObjectRemoval'
import { RemovalStatus } from './RemovalStatus'
import { drawOverlays, drawPostEffects, layoutSticker } from '../render/stages'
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
  renderFull: () => Promise<RenderResult>
  getOutputSize: () => OutputSize | null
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
  onZoomPanChange: ((val: { zoom: number; panX: number; panY: number }) => void) | null
  onApplyChange: ((updater: (s: EditState) => EditState, options?: ApplyOptions) => void) | null
  onBeautyProcessingChange?: ((processing: boolean) => void) | null
}

interface InlineTextEditorProps {
  textOverlays: TextOverlay[] | undefined
  editingTextId: string | null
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
  resizing?: boolean
  initDist?: number
  initSize?: number
  sizeKey?: string
  stateKey?: string
}

interface LiveHeal {
  op: HealOp
  session: HealSession
}

interface TouchState {
  lastDistance: number
  startPanX: number
  startPanY: number
}

function InlineTextEditor({ textOverlays, editingTextId, onSave, onCancel }: InlineTextEditorProps) {
  const t = textOverlays?.find((o) => String(o.id) === editingTextId)
  if (!t) return null
  const fontSize = t.fontSize ?? 32
  return (
    <div
      className="absolute z-30"
      style={{
        left: `${(t.x ?? 0.5) * 100}%`,
        top: `${(t.y ?? 0.5) * 100}%`,
        transform: `translate(-50%, -50%)${t.rotation ? ` rotate(${t.rotation}deg)` : ''}`,
      }}
    >
      <input
        autoFocus
        type="text"
        defaultValue={t.text || 'Text'}
        onBlur={(e: React.FocusEvent<HTMLInputElement>) => onSave(e.target.value.trim())}
        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          if (e.key === 'Escape') onCancel()
        }}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
        onMouseDown={(e: React.MouseEvent) => e.stopPropagation()}
        onTouchStart={(e: React.TouchEvent) => e.stopPropagation()}
        className="bg-black/60 backdrop-blur-sm border-2 border-indigo-500 rounded-lg px-3 py-1.5 text-center outline-none shadow-lg shadow-indigo-500/20"
        style={{
          color: t.color ?? '#ffffff',
          fontSize: `${Math.min(fontSize, 48)}px`,
          fontFamily: t.fontFamily || 'sans-serif',
          fontWeight: t.fontWeight === 'bold' ? 'bold' : 'normal',
          fontStyle: t.fontStyle === 'italic' ? 'italic' : 'normal',
          minWidth: '80px',
          caretColor: '#818cf8',
        }}
      />
    </div>
  )
}

export function EditorCanvas({ imageSrc, editState, canvasRef, handleRef, viewportRef, faceKeypoints, historyIndex, onZoomPanChange, onApplyChange, onBeautyProcessingChange }: EditorCanvasProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isDrawing, setIsDrawing] = useState<boolean>(false)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const [loadCount, setLoadCount] = useState<number>(0)
  const currentStrokeRef = useRef<BrushStroke | null>(null)
  const touchRef = useRef<TouchState>({ lastDistance: 0, startPanX: 0, startPanY: 0 })
  const [containerSize, setContainerSize] = useState<{ w: number; h: number } | null>(null)
  const [healCursor, setHealCursor] = useState<CanvasPoint | null>(null)
  const liveHealRef = useRef<LiveHeal | null>(null)
  const [pickerBadge, setPickerBadge] = useState<{ x: number; y: number; color: string } | null>(null)
  const draggingRef = useRef<DragState | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const dragMovedRef = useRef<boolean>(false)
  const lastTapRef = useRef<number>(0)
  const workerBusyRef = useRef<boolean>(false)
  const redrawRef = useRef<(() => void) | null>(null)
  const geometryRef = useRef<Geometry | null>(null)
  const failuresRef = useRef<number>(0)
  const [previewFailed, setPreviewFailed] = useState<boolean>(false)
  const gestureRef = useRef<number>(0)
  /** Colour-graded photo without overlays; rebuilt only when something under them changes */
  const baseRef = useRef<{ canvas: HTMLCanvasElement; key: unknown[] } | null>(null)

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
    cropRatio, customCrop, zoom, panX, panY, textOverlays, shapeOverlays, layerVisibility,
    drawingMode, brushColor, brushSize, brushOpacity, healSource,
    selectionMask, selectionSize, wandTolerance, resize, retouch,
    beauty, faceReshape, makeup, emotion, ageTransform, faceStickers,
  } = editState

  const cropActive = cropRatio !== 'original'
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null)

  const cropOverlayRegion = useMemo(() => {
    if (!cropActive) return null
    if (customCrop && customCrop.w > 0 && customCrop.h > 0) {
      return { x: customCrop.x, y: customCrop.y, w: customCrop.w, h: customCrop.h }
    }
    if (!imageDims) return null
    const { sx, sy, sw, sh } = getCropRegion(imageDims.w, imageDims.h, cropRatio)
    return { x: sx / imageDims.w, y: sy / imageDims.h, w: sw / imageDims.w, h: sh / imageDims.h }
  }, [cropActive, cropRatio, customCrop, imageDims])

  const handleCropChange = useCallback((region: { x: number; y: number; w: number; h: number }) => {
    if (!onApplyChange) return
    onApplyChange((s) => ({
      ...s,
      customCrop: region,
      cropRatio: s.cropRatio === 'original' ? 'custom' : s.cropRatio,
    }), { coalesce: `crop-${gestureRef.current}` })
  }, [onApplyChange])

  const beautyResultRef = useRef<HTMLCanvasElement | null>(null)
  const beautyRunIdRef = useRef<number>(0)
  const beautyJobRef = useRef<Promise<void> | null>(null)

  /** Preview position (0-1) → photo position (0-1) */
  const toSource = useCallback((p: CanvasPoint): CanvasPoint => {
    const g = geometryRef.current
    if (!g) return p
    const s = transformPoint(invert(g.toLayout), { x: p.x * g.layout.width, y: p.y * g.layout.height })
    return { x: s.x / g.source.w, y: s.y / g.source.h }
  }, [])

  const removal = useObjectRemoval({ imageRef, geometryRef, redrawRef, imageSrc, editState, historyIndex, onApplyChange })
  const { drawPainted, removeSelection } = removal

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const img = imageRef.current
    if (!canvas || !img || !img.complete || !img.naturalWidth || !containerSize) return

    const dpr = window.devicePixelRatio || 1
    const live = liveHealRef.current
    const photo = live ? live.session.canvas : getRetouchedSource(img, retouch)
    const geometry = computeGeometry(sourceSize(img), editState, containerSize)
    geometryRef.current = geometry
    const { layout } = geometry

    const key: unknown[] = [
      img.src, photo, live?.op.points.length ?? 0, beautyResultRef.current, dpr, containerSize,
      ...BASE_EDIT_KEYS.map((k) => editState[k]),
    ]
    const cached = baseRef.current
    if (!cached || key.some((v, i) => v !== cached.key[i])) {
      const base = { canvas: cached?.canvas ?? document.createElement('canvas'), key }
      baseRef.current = base
      let drawn = true
      try {
        renderBase(base.canvas, photo, beautyResultRef.current, geometry, editState, dpr)
        failuresRef.current = 0
        setPreviewFailed(false)
      } catch (err) {
        console.warn('[Preview]', err)
        drawn = false
        // Don't keep the ungraded photo. A lost graphics context usually recovers on the next try.
        baseRef.current = { canvas: base.canvas, key: [] }
        if (++failuresRef.current < 3) requestAnimationFrame(() => redrawRef.current?.())
        else setPreviewFailed(true)
      }
      if (drawn && needsPixelWorker(editState)) {
        if (workerBusyRef.current) {
          // Forget this base so the redraw after the current job rebuilds it.
          baseRef.current = { canvas: base.canvas, key: [] }
        } else {
          workerBusyRef.current = true
          runPixelWorker(base.canvas, editState, dpr)
            .then((pixels) => {
              if (baseRef.current === base) base.canvas.getContext('2d')!.putImageData(pixels, 0, 0)
            })
            .catch((err) => console.warn('[Preview]', err))
            .finally(() => {
              workerBusyRef.current = false
              redrawRef.current?.()
            })
        }
      }
    }

    const base = baseRef.current!.canvas
    canvas.width = base.width
    canvas.height = base.height
    // The Resize tool only changes the proportions here; exports use the exact size.
    const resized = resize && resize.width > 0 && resize.height > 0
    const fit = resized ? Math.min(layout.width / resize.width, layout.height / resize.height) : 1
    canvas.style.width = `${resized ? resize.width * fit : layout.width}px`
    canvas.style.height = `${resized ? resize.height * fit : layout.height}px`

    const ctx = canvas.getContext('2d')!
    ctx.drawImage(base, 0, 0)
    const stage = makeStage(canvas, geometry, editState, faceKeypoints)
    drawPostEffects(stage)
    drawOverlays(stage, currentStrokeRef.current)

    // Editing guides below are never part of an export.
    if (drawingMode === 'heal') {
      const radius = (brushSize ?? 5) * 0.5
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
  }, [editState, retouch, resize, drawingMode, brushSize, healSource, healCursor, selectionMask, selectionSize, containerSize, faceKeypoints, canvasRef, toSource, drawPainted])

  const throttledDraw = useThrottledDraw(drawCanvas, 32)

  useEffect(() => { redrawRef.current = throttledDraw }, [throttledDraw])

  const handleImageLoad = useCallback(() => {
    const img = imageRef.current
    if (img) setImageDims({ w: img.naturalWidth, h: img.naturalHeight })
    setLoadedSrc(imageSrc)
    setLoadCount((n) => n + 1)
    beautyResultRef.current = null
    beautyRunIdRef.current++
    invalidateFaceCache()
    throttledDraw()
  }, [throttledDraw, imageSrc])

  useEffect(() => {
    throttledDraw()
  }, [throttledDraw, imageSrc])

  const hasBeautyEffect = hasActiveBeauty(beauty) || hasActiveReshape(faceReshape) || hasActiveMakeup(makeup) || hasActiveEmotion(emotion) || hasActiveAge(ageTransform)
  const [beautyProcessing, setBeautyProcessing] = useState<boolean>(false)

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

        beautyResultRef.current = result?.canvas ?? null
        redrawRef.current?.()
      } catch {
        // Face detection may fail — no face in image, or model loading issue
      } finally {
        if (!cancelled && beautyRunIdRef.current === myRunId) {
          setBeautyProcessing(false)
        }
      }
    })()

    return () => { cancelled = true }
  }, [hasBeautyEffect, beauty, faceReshape, makeup, emotion, ageTransform, retouch, imageSrc, loadCount])

  useImperativeHandle(handleRef, () => ({
    renderFull: async () => {
      await beautyJobRef.current
      const img = imageRef.current
      if (!img?.naturalWidth || !containerSize) throw new Error('The photo is still loading')
      return renderImage({ source: img, edits: editState, viewport: containerSize, beauty: beautyResultRef.current, faceKeypoints })
    },
    getOutputSize: () => {
      const img = imageRef.current
      return img?.naturalWidth && containerSize ? getOutputSize(sourceSize(img), editState, containerSize) : null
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
  }), [editState, containerSize, faceKeypoints, selectionMask, selectionSize, onApplyChange, removeSelection])

  const getCanvasPoint = useCallback((e: MouseEvent | React.MouseEvent): CanvasPoint | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    }
  }, [canvasRef])

  const getCanvasPointFromTouch = useCallback((touch: React.Touch | Touch): CanvasPoint | null => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return {
      x: (touch.clientX - rect.left) / rect.width,
      y: (touch.clientY - rect.top) / rect.height,
    }
  }, [canvasRef])

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault()
      if (!onZoomPanChange) return
      const delta = e.deltaY > 0 ? -0.1 : 0.1
      const newZoom = Math.max(0.5, Math.min(4, zoom + delta))
      onZoomPanChange({ zoom: newZoom, panX, panY })
    },
    [zoom, panX, panY, onZoomPanChange],
  )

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
    const session = beginHeal(cloneToCanvas(getRetouchedSource(img, retouch)), op)
    session.dab(start)
    liveHealRef.current = { op, session }
    setIsDrawing(true)
  }, [healSource, brushSize, retouch, toSource])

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
    setIsDrawing(false)
    onApplyChange?.((s) => ({ ...s, retouch: [...(s.retouch || []), live.op] }))
  }, [onApplyChange])

  const selectWithWand = useCallback((pt: CanvasPoint) => {
    // Read the photo itself, not the preview with its text and selection tint.
    const base = baseRef.current?.canvas
    if (!base) return
    const size = { w: base.width, h: base.height }
    const pixels = base.getContext('2d')!.getImageData(0, 0, size.w, size.h)
    const mask = magicWandSelect(pixels, Math.floor(pt.x * size.w), Math.floor(pt.y * size.h), wandTolerance ?? 32, true)
    onApplyChange?.((s) => ({ ...s, selectionMask: mask.buffer, selectionSize: size }))
  }, [wandTolerance, onApplyChange])

  const hitTestOverlay = useCallback((pt: CanvasPoint): DragState | null => {
    const g = geometryRef.current
    if (!g) return null
    const { width: displayW, height: displayH } = g.layout

    if (textOverlays?.length) {
      for (let i = textOverlays.length - 1; i >= 0; i--) {
        const t = textOverlays[i]
        if (layerVisibility?.[t.id] === false) continue
        const tx = t.x ?? 0.5
        const ty = t.y ?? 0.5
        const fontSize = t.fontSize ?? 32
        const hitW = Math.max(60, fontSize * (t.text?.length || 4) * 0.6) / displayW
        const hitH = Math.max(40, fontSize * 1.4) / displayH
        if (Math.abs(pt.x - tx) < hitW / 2 && Math.abs(pt.y - ty) < hitH / 2) {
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

  const handlePickColor = useCallback((e: React.MouseEvent | MouseEvent) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    const cx = Math.round((e.clientX - rect.left) * dpr * (canvas.width / (rect.width * dpr)))
    const cy = Math.round((e.clientY - rect.top) * dpr * (canvas.height / (rect.height * dpr)))
    const ctx = canvas.getContext('2d')!
    const pixel = ctx.getImageData(cx, cy, 1, 1).data
    const hex = '#' + [pixel[0], pixel[1], pixel[2]].map(c => c.toString(16).padStart(2, '0')).join('')
    navigator.clipboard?.writeText(hex).catch(() => {})
    onApplyChange?.((s) => ({ ...s, pickedColor: hex }))
    setPickerBadge({ x: e.clientX - rect.left, y: e.clientY - rect.top, color: hex })
    setTimeout(() => setPickerBadge(null), 2000)
  }, [canvasRef, onApplyChange])

  const handleMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (editingTextId) setEditingTextId(null)

      if (drawingMode === 'picker') {
        handlePickColor(e)
        return
      }
      if (drawingMode === 'wand') {
        const pt = getCanvasPoint(e)
        if (!pt) return
        selectWithWand(pt)
        return
      }
      if (drawingMode === 'heal') {
        const pt = getCanvasPoint(e)
        if (!pt) return

        if (!healSource) {
          onApplyChange?.((s) => ({ ...s, healSource: pt }))
          return
        }

        startHeal(pt)
        return
      }
      if (drawingMode === 'remove') {
        const pt = getCanvasPoint(e)
        if (pt) removal.begin(toSource(pt))
        return
      }
      if (drawingMode) {
        const pt = getCanvasPoint(e)
        if (!pt) return
        setIsDrawing(true)
        currentStrokeRef.current = {
          points: [pt],
          color: drawingMode === 'eraser' ? '#000000' : brushColor,
          size: brushSize,
          opacity: brushOpacity,
          tool: drawingMode,
        }
        return
      }

      const pt = getCanvasPoint(e)
      if (!pt) return
      const hit = hitTestOverlay(pt)
      if (hit) {
        e.preventDefault()
        draggingRef.current = hit
        dragMovedRef.current = false
      }
    },
    [drawingMode, brushColor, brushSize, brushOpacity, getCanvasPoint, healSource, onApplyChange, startHeal, selectWithWand, handlePickColor, hitTestOverlay, editingTextId, removal, toSource],
  )

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (removal.isPainting()) {
        const pt = getCanvasPoint(e)
        if (pt) removal.extend(toSource(pt))
        return
      }
      if (drawingMode === 'heal') {
        const pt = getCanvasPoint(e)
        if (pt) setHealCursor(pt)

        if (liveHealRef.current) {
          if (pt) continueHeal(pt)
          return
        }
      }
      if (isDrawing && currentStrokeRef.current) {
        const pt = getCanvasPoint(e)
        if (!pt) return
        currentStrokeRef.current = {
          ...currentStrokeRef.current,
          points: [...currentStrokeRef.current.points, pt],
        }
        throttledDraw()
        return
      }

      if (draggingRef.current && onApplyChange) {
        dragMovedRef.current = true
        const pt = getCanvasPoint(e)
        if (!pt) return
        const d = draggingRef.current
        const newX = Math.max(0, Math.min(1, pt.x - d.offsetX))
        const newY = Math.max(0, Math.min(1, pt.y - d.offsetY))
        if (d.type === 'text') {
          onApplyChange((s) => ({
            ...s,
            textOverlays: (s.textOverlays || []).map((item) =>
              item.id === d.id ? { ...item, x: newX, y: newY } : item
            ),
          }), { coalesce: `drag-${gestureRef.current}` })
        } else if (d.type === 'face-sticker') {
          onApplyChange((s) => ({
            ...s,
            faceStickers: (s.faceStickers || []).map((item) =>
              item.id === d.id ? { ...item, manualX: newX, manualY: newY } : item
            ),
          }), { coalesce: `drag-${gestureRef.current}` })
        } else {
          onApplyChange((s) => ({
            ...s,
            shapeOverlays: (s.shapeOverlays || []).map((item) =>
              item.id === d.id ? { ...item, x: newX, y: newY } : item
            ),
          }), { coalesce: `drag-${gestureRef.current}` })
        }
      }
    },
    [isDrawing, getCanvasPoint, throttledDraw, drawingMode, continueHeal, onApplyChange, removal, toSource],
  )

  const handleMouseUp = useCallback(() => {
    if (draggingRef.current) {
      const d = draggingRef.current
      const wasTap = !dragMovedRef.current
      draggingRef.current = null
      if (wasTap && d.type === 'text') {
        setEditingTextId(String(d.id))
      }
      return
    }
    if (removal.finish()) return
    if (liveHealRef.current) {
      finishHeal()
      return
    }
    if (isDrawing && currentStrokeRef.current && onApplyChange) {
      const finishedStroke = currentStrokeRef.current
      currentStrokeRef.current = null
      setIsDrawing(false)
      onApplyChange((s) => ({
        ...s,
        brushStrokes: [...(s.brushStrokes || []), finishedStroke],
      }))
      return
    }
  }, [isDrawing, onApplyChange, finishHeal, removal])

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1 && drawingMode) {
      e.preventDefault()
      const touch = e.touches[0]
      const pt = getCanvasPointFromTouch(touch)
      if (!pt) return

      if (drawingMode === 'picker') {
        const canvas = canvasRef.current
        if (!canvas) return
        const rect = canvas.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        const cx = Math.round((touch.clientX - rect.left) * dpr * (canvas.width / (rect.width * dpr)))
        const cy = Math.round((touch.clientY - rect.top) * dpr * (canvas.height / (rect.height * dpr)))
        const ctx = canvas.getContext('2d')!
        const pixel = ctx.getImageData(cx, cy, 1, 1).data
        const hex = '#' + [pixel[0], pixel[1], pixel[2]].map(c => c.toString(16).padStart(2, '0')).join('')
        navigator.clipboard?.writeText(hex).catch(() => {})
        onApplyChange?.((s) => ({ ...s, pickedColor: hex }))
        setPickerBadge({ x: touch.clientX - rect.left, y: touch.clientY - rect.top, color: hex })
        setTimeout(() => setPickerBadge(null), 2000)
        return
      }

      if (drawingMode === 'wand') {
        selectWithWand(pt)
        return
      }

      if (drawingMode === 'heal') {
        setHealCursor(pt)
        if (!healSource) {
          onApplyChange?.((s) => ({ ...s, healSource: pt }))
          return
        }
        startHeal(pt)
        return
      }

      if (drawingMode === 'remove') {
        removal.begin(toSource(pt))
        return
      }

      setIsDrawing(true)
      currentStrokeRef.current = {
        points: [pt],
        color: drawingMode === 'eraser' ? '#000000' : brushColor,
        size: brushSize,
        opacity: brushOpacity,
        tool: drawingMode,
      }
    } else if (e.touches.length === 1 && !drawingMode) {
      const now = Date.now()
      if (now - lastTapRef.current < 300 && onZoomPanChange) {
        lastTapRef.current = 0
        e.preventDefault()
        onZoomPanChange({ zoom: 1, panX: 0, panY: 0 })
        return
      }
      lastTapRef.current = now

      const touch = e.touches[0]
      const pt = getCanvasPointFromTouch(touch)
      if (!pt) return
      const hit = hitTestOverlay(pt)
      if (hit) {
        e.preventDefault()
        draggingRef.current = hit
        dragMovedRef.current = false
      }
    } else if (e.touches.length === 2) {
      e.preventDefault()
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (draggingRef.current) {
        const d = draggingRef.current
        const key = d.type === 'text' ? 'textOverlays' : 'shapeOverlays'
        const sizeKey = d.type === 'text' ? 'fontSize' : 'size'
        const items = d.type === 'text' ? textOverlays : shapeOverlays
        const item = items?.find((o) => o.id === d.id)
        d.resizing = true
        d.initDist = dist
        d.initSize = (item ? (item as unknown as Record<string, number>)[sizeKey] : undefined) ?? (d.type === 'text' ? 32 : 40)
        d.sizeKey = sizeKey
        d.stateKey = key
        return
      }

      setIsDrawing(false)
      currentStrokeRef.current = null
      liveHealRef.current = null
      removal.abandon()
      touchRef.current.lastDistance = dist
      touchRef.current.startPanX = panX
      touchRef.current.startPanY = panY
    }
  }, [drawingMode, brushColor, brushSize, brushOpacity, panX, panY, getCanvasPointFromTouch, healSource, onApplyChange, canvasRef, startHeal, selectWithWand, hitTestOverlay, textOverlays, shapeOverlays, onZoomPanChange, removal, toSource])

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1 && removal.isPainting()) {
      e.preventDefault()
      const pt = getCanvasPointFromTouch(e.touches[0])
      if (pt) removal.extend(toSource(pt))
      return
    }
    if (e.touches.length === 1 && liveHealRef.current) {
      e.preventDefault()
      const touch = e.touches[0]
      const pt = getCanvasPointFromTouch(touch)
      if (!pt) return
      setHealCursor(pt)
      continueHeal(pt)
    } else if (e.touches.length === 1 && isDrawing && currentStrokeRef.current) {
      e.preventDefault()
      const touch = e.touches[0]
      const pt = getCanvasPointFromTouch(touch)
      if (!pt) return
      currentStrokeRef.current = {
        ...currentStrokeRef.current,
        points: [...currentStrokeRef.current.points, pt],
      }
      throttledDraw()
    } else if (e.touches.length === 1 && draggingRef.current && onApplyChange) {
      e.preventDefault()
      dragMovedRef.current = true
      const touch = e.touches[0]
      const pt = getCanvasPointFromTouch(touch)
      if (!pt) return
      const d = draggingRef.current
      const newX = Math.max(0, Math.min(1, pt.x - d.offsetX))
      const newY = Math.max(0, Math.min(1, pt.y - d.offsetY))
      if (d.type === 'text') {
        onApplyChange((s) => ({
          ...s,
          textOverlays: (s.textOverlays || []).map((item) =>
            item.id === d.id ? { ...item, x: newX, y: newY } : item
          ),
        }), { coalesce: `drag-${gestureRef.current}` })
      } else if (d.type === 'face-sticker') {
        onApplyChange((s) => ({
          ...s,
          faceStickers: (s.faceStickers || []).map((item) =>
            item.id === d.id ? { ...item, manualX: newX, manualY: newY } : item
          ),
        }), { coalesce: `drag-${gestureRef.current}` })
      } else {
        onApplyChange((s) => ({
          ...s,
          shapeOverlays: (s.shapeOverlays || []).map((item) =>
            item.id === d.id ? { ...item, x: newX, y: newY } : item
          ),
        }), { coalesce: `drag-${gestureRef.current}` })
      }
    } else if (e.touches.length === 2 && draggingRef.current?.resizing && onApplyChange) {
      e.preventDefault()
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.sqrt(dx * dx + dy * dy)
      const d = draggingRef.current
      if (d.initDist && d.initDist > 0) {
        const scale = dist / d.initDist
        const minSize = d.type === 'text' ? 12 : 10
        const maxSize = d.type === 'text' ? 200 : 300
        const newSize = Math.round(Math.max(minSize, Math.min(maxSize, (d.initSize ?? 40) * scale)))
        if (d.type === 'text') {
          onApplyChange((s) => ({
            ...s,
            textOverlays: (s.textOverlays || []).map((item) =>
              item.id === d.id ? { ...item, fontSize: newSize } : item
            ),
          }), { coalesce: `drag-${gestureRef.current}` })
        } else {
          onApplyChange((s) => ({
            ...s,
            shapeOverlays: (s.shapeOverlays || []).map((item) =>
              item.id === d.id ? { ...item, size: newSize } : item
            ),
          }), { coalesce: `drag-${gestureRef.current}` })
        }
      }
    } else if (e.touches.length === 2 && onZoomPanChange) {
      e.preventDefault()
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const distance = Math.sqrt(dx * dx + dy * dy)
      const prev = touchRef.current.lastDistance
      if (prev > 0) {
        const scale = distance / prev
        const newZoom = Math.max(0.5, Math.min(4, zoom * scale))
        onZoomPanChange({ zoom: newZoom, panX, panY })
      }
      touchRef.current.lastDistance = distance
    }
  }, [isDrawing, zoom, panX, panY, onZoomPanChange, getCanvasPointFromTouch, throttledDraw, continueHeal, onApplyChange, removal, toSource])

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 0) {
      if (draggingRef.current) {
        const d = draggingRef.current
        const wasTap = !dragMovedRef.current
        draggingRef.current = null
        if (wasTap && d.type === 'text') {
          setEditingTextId(String(d.id))
        }
        return
      }
      if (removal.finish()) return
      if (liveHealRef.current) {
        finishHeal()
        return
      }
      if (isDrawing && currentStrokeRef.current && onApplyChange) {
        const finishedStroke = currentStrokeRef.current
        currentStrokeRef.current = null
        setIsDrawing(false)
        onApplyChange((s) => ({
          ...s,
          brushStrokes: [...(s.brushStrokes || []), finishedStroke],
        }))
        return
      }
      touchRef.current.lastDistance = 0
    } else if (e.touches.length === 1) {
      touchRef.current.lastDistance = 0
    }
  }, [isDrawing, onApplyChange, finishHeal, removal])

  const handleContainerMouseMove = useCallback((e: React.MouseEvent) => {
    if (drawingMode === 'heal' && !isDrawing) {
      const pt = getCanvasPoint(e)
      if (pt) setHealCursor(pt)
      throttledDraw()
    }
  }, [drawingMode, isDrawing, getCanvasPoint, throttledDraw])

  const handleMouseLeave = useCallback(() => {
    if (drawingMode === 'heal') {
      setHealCursor(null)
      throttledDraw()
    }
  }, [drawingMode, throttledDraw])

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [handleMouseMove, handleMouseUp])

  return (
    <div
      ref={containerRef}
      className="min-w-0 flex-1 min-h-0 relative bg-zinc-900/50 lg:rounded-xl p-2 pb-[72px] lg:p-4 lg:pb-4 overflow-hidden flex items-center justify-center touch-none"
      onWheel={handleWheel}
      onPointerDownCapture={() => { gestureRef.current++ }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleContainerMouseMove}
      onMouseLeave={handleMouseLeave}
      onDoubleClick={(e: React.MouseEvent) => {
        if (!drawingMode && onZoomPanChange) {
          e.preventDefault()
          onZoomPanChange({ zoom: 1, panX: 0, panY: 0 })
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{ cursor: drawingMode === 'remove' ? removal.cursor : drawingMode === 'picker' || drawingMode === 'wand' ? 'crosshair' : drawingMode === 'heal' ? (healSource ? 'cell' : 'crosshair') : drawingMode ? 'crosshair' : 'default' }}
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
        className="relative"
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
            onSave={(val: string) => {
              if (val && onApplyChange) {
                onApplyChange((s) => ({
                  ...s,
                  textOverlays: (s.textOverlays || []).map((item) =>
                    String(item.id) === editingTextId ? { ...item, text: val } : item
                  ),
                }))
              }
              setEditingTextId(null)
            }}
            onCancel={() => setEditingTextId(null)}
          />
        )}
        <CropOverlay
          cropRegion={cropOverlayRegion!}
          onCropChange={handleCropChange}
          isActive={cropActive && !drawingMode}
          cropRatio={cropRatio}
        />
      </div>
    </div>
  )
}
