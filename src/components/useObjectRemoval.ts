import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ApplyOptions } from '../hooks/useEditHistory'
import type { Point } from '../render/layout'
import type { Geometry } from '../render/renderImage'
import { RemovalError, startRemoval, tracePainted, visibleShare, type RemovalJob, type RemovalTarget } from '../render/removeObject'
import { getRetouchedSource, selectionToEdit } from '../render/retouch'
import { setRemoving } from '../state/photoWork'
import { addRemoval, isRemovalStale, type RemovalContext } from '../state/removal'
import { aiJobs } from '../state/aiJobs'
import { toolSize } from '../state/toolSize'
import type { EditState } from '../types'

export type RemovalProgress = { status: 'running'; fraction: number } | { status: 'failed' | 'note'; message: string }

interface ObjectRemovalOptions {
  imageRef: React.RefObject<HTMLImageElement | null>
  geometryRef: React.RefObject<Geometry | null>
  redrawRef: React.RefObject<(() => void) | null>
  imageSrc: string
  editState: EditState
  /** How much larger than its layout size the photo is shown right now: `editState` is only renewed when the photo has to be redrawn */
  zoom: number
  historyIndex: number
  onApplyChange: ((updater: (s: EditState) => EditState, options?: ApplyOptions) => void) | null
}

/** Points in fractions of the photo; the radius is a fraction of its width */
interface Painted {
  points: Point[]
  radius: number
}

const MAX_CURSOR = 120
/** Screen pixels: a stroke thinner than this that changes a smaller area than this is easily missed */
const THIN_STROKE = 10
const BARELY_VISIBLE = 150

function brushCursor(size: number): string {
  const d = Math.max(6, Math.round(size))
  if (d > MAX_CURSOR) return 'crosshair'
  const c = d / 2 + 1
  const ring = (color: string, width: number): string => `<circle cx="${c}" cy="${c}" r="${d / 2 - 0.5}" fill="none" stroke="${color}" stroke-width="${width}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d + 2}" height="${d + 2}">${ring('black', 2)}${ring('white', 1)}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(c)} ${Math.round(c)}, crosshair`
}

/** The Remove tool: painting over something, the job that fills it, and its result. */
export function useObjectRemoval({ imageRef, geometryRef, redrawRef, imageSrc, editState, zoom, historyIndex, onApplyChange }: ObjectRemovalOptions) {
  const [job, setJob] = useState<RemovalProgress | null>(null)
  const paintingRef = useRef<boolean>(false)
  const paintedRef = useRef<Painted | null>(null)
  const runningRef = useRef<{ job: RemovalJob; context: RemovalContext } | null>(null)
  const { retouch, drawingMode, selectionMask, selectionSize } = editState
  const brushSize = toolSize(editState)

  const stop = useCallback((message?: string) => {
    runningRef.current?.job.cancel()
    runningRef.current = null
    paintingRef.current = false
    paintedRef.current = null
    setJob(message ? { status: 'failed', message } : null)
    redrawRef.current?.()
  }, [redrawRef])

  const run = useCallback((target: RemovalTarget) => {
    const img = imageRef.current
    if (!img?.naturalWidth) return
    // Its result would be pixels of the photo that is about to be replaced
    if (aiJobs.isReplacingPhoto()) {
      stop('An AI tool is still working on this photo. Try again when it has finished.')
      return
    }
    try {
      const photo = getRetouchedSource(img, retouch)
      const shown = (geometryRef.current?.layout.scale ?? 1) * zoom
      const shownPixels = img.naturalWidth * img.naturalHeight * shown * shown
      const started = startRemoval(photo, target, (fraction) => setJob({ status: 'running', fraction }))
      const current = { job: started, context: { imageSrc, retouch, drawingMode, historyIndex } }
      runningRef.current = current
      setJob({ status: 'running', fraction: 0 })
      started.result.then(
        (op) => {
          if (runningRef.current !== current) return
          const tooSmall = 'points' in target && target.radius * 2 * img.naturalWidth * shown < THIN_STROKE
            && visibleShare(photo, op) * shownPixels < BARELY_VISIBLE
          onApplyChange?.((s) => addRemoval(s, op, retouch, 'selection' in target))
          stop()
          if (tooSmall) {
            setJob({ status: 'note', message: 'That stroke was too small to change much. Try a bigger size, and paint over all of it.' })
          }
        },
        (error: unknown) => {
          if (runningRef.current !== current) return
          console.warn('[Remove]', error)
          stop(error instanceof RemovalError ? error.message : 'That could not be removed. Try a smaller area.')
        },
      )
    } catch (error) {
      console.warn('[Remove]', error)
      stop(error instanceof RemovalError ? error.message : 'That could not be removed. Try a smaller area.')
    }
  }, [imageRef, geometryRef, imageSrc, retouch, drawingMode, zoom, historyIndex, onApplyChange, stop])

  // The result only fits the photo it was made from, and undoing means it is not wanted.
  useEffect(() => {
    const running = runningRef.current
    const now = { imageSrc, retouch, drawingMode, historyIndex }
    if (running && isRemovalStale(running.context, now)) stop()
    else if (running) running.context = now
    else if (paintingRef.current && drawingMode !== 'remove') stop()
  }, [imageSrc, retouch, drawingMode, historyIndex, stop])

  useEffect(() => () => runningRef.current?.job.cancel(), [])

  const begin = useCallback((p: Point) => {
    const g = geometryRef.current
    if (!g || runningRef.current) return
    paintingRef.current = true
    paintedRef.current = { points: [p], radius: (brushSize * 0.5) / g.layout.scale / g.source.w }
    setJob(null)
    redrawRef.current?.()
  }, [geometryRef, redrawRef, brushSize])

  const extend = useCallback((p: Point) => {
    paintedRef.current?.points.push(p)
    redrawRef.current?.()
  }, [redrawRef])

  /** True when a stroke was being painted */
  const finish = useCallback((): boolean => {
    if (!paintingRef.current || !paintedRef.current) return false
    paintingRef.current = false
    run(paintedRef.current)
    return true
  }, [run])

  /** Drop an unfinished stroke, such as when a pinch starts */
  const abandon = useCallback(() => {
    if (paintingRef.current) stop()
  }, [stop])

  const removeSelection = useCallback(() => {
    const g = geometryRef.current
    if (!g || !selectionMask || !selectionSize || runningRef.current) return
    const layout = { w: g.layout.width, h: g.layout.height }
    run({ selection: selectionToEdit('erase', selectionMask, selectionSize, layout, g.toLayout, g.source) })
  }, [geometryRef, selectionMask, selectionSize, run])

  /** Tint what has been painted. `ctx` must be in layout pixels. */
  const drawPainted = useCallback((ctx: CanvasRenderingContext2D, { toLayout, source }: Geometry) => {
    const painted = paintedRef.current
    if (!painted) return
    ctx.save()
    ctx.transform(...toLayout)
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)'
    tracePainted(ctx, painted.points, painted.radius, source)
    ctx.restore()
  }, [])

  const isPainting = useCallback((): boolean => paintingRef.current, [])
  const cancel = useCallback(() => stop(), [stop])
  const running = job?.status === 'running'
  useEffect(() => {
    setRemoving(running)
    return () => setRemoving(false)
  }, [running])
  const cursor = running ? 'progress' : brushCursor(brushSize * zoom)

  return useMemo(
    () => ({ job, cursor, begin, extend, finish, abandon, isPainting, cancel, dismiss: cancel, removeSelection, drawPainted }),
    [job, cursor, begin, extend, finish, abandon, isPainting, cancel, removeSelection, drawPainted],
  )
}
