import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import type { Point } from '../render/layout'
import { takesTyping } from '../state/shortcuts'
import { FIT_VIEW, panBy, wheelZoomFactor, zoomAt, type View } from '../state/viewTransform'

/** Safari's own pinch events; it doesn't report a trackpad pinch as a wheel event */
interface SafariGestureEvent extends UIEvent {
  scale: number
  clientX: number
  clientY: number
}

export interface CanvasGestureHandlers {
  /** A finger, pen or main mouse button went down. Return true to get the rest of the drag. */
  onPress: (at: Point, isTouch: boolean) => boolean
  onDrag: (at: Point) => void
  /** The drag ended, or the system took the touch away */
  onRelease: (cancelled: boolean) => void
  /** A second finger came down during a drag. Return true to get the pinch instead of zooming. */
  onPinchStart: (heldMs: number) => boolean
  /** Distance between the fingers relative to the start of the pinch */
  onPinch: (scale: number) => void
  onChangeView: (change: (view: View) => View) => void
}

type Active =
  | { kind: 'tool'; pointerId: number; since: number }
  | { kind: 'pan'; pointerId: number; last: Point }
  | { kind: 'pinch'; distance: number; middle: Point; overlay: boolean; startDistance: number }

const DOUBLE_TAP_MS = 300
const DOUBLE_TAP_DISTANCE = 30

const pointOf = (e: { clientX: number; clientY: number }): Point => ({ x: e.clientX, y: e.clientY })
const distanceOf = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)
/** Buttons and text fields shown over the photo handle their own input */
const isControl = (target: EventTarget | null): boolean => target instanceof Element && !!target.closest('button, input, textarea')

/**
 * Sorts pointer input on the canvas into tool drags, panning, zooming and pinching.
 * `photoRef` is the element that gets the zoom and pan transform.
 */
export function useCanvasGestures(
  containerRef: RefObject<HTMLElement | null>,
  photoRef: RefObject<HTMLElement | null>,
  handlers: CanvasGestureHandlers,
) {
  const handlersRef = useRef<CanvasGestureHandlers>(handlers)
  const activeRef = useRef<Active | null>(null)
  const fingersRef = useRef<Map<number, Point>>(new Map())
  const lastTapRef = useRef<{ time: number; at: Point } | null>(null)
  const hoveringRef = useRef<boolean>(false)
  const [spaceHeld, setSpaceHeld] = useState<boolean>(false)
  const [panning, setPanning] = useState<boolean>(false)

  useEffect(() => { handlersRef.current = handlers })

  const zoomBy = useCallback((factor: number, at: Point | null) => {
    const container = containerRef.current
    const photo = photoRef.current
    if (!container || !photo) return
    // Offsets ignore the transform, so this is the centre of the photo before zoom and pan
    const box = container.getBoundingClientRect()
    const center = {
      x: box.left + photo.offsetLeft + photo.offsetWidth / 2,
      y: box.top + photo.offsetTop + photo.offsetHeight / 2,
    }
    const offset = at ? { x: at.x - center.x, y: at.y - center.y } : { x: 0, y: 0 }
    const size = { w: photo.offsetWidth, h: photo.offsetHeight }
    handlersRef.current.onChangeView((view) => zoomAt(view, view.zoom * factor, offset, size))
  }, [containerRef, photoRef])

  const moveBy = useCallback((dx: number, dy: number) => {
    const photo = photoRef.current
    if (!photo) return
    const size = { w: photo.offsetWidth, h: photo.offsetHeight }
    handlersRef.current.onChangeView((view) => panBy(view, dx, dy, size))
  }, [photoRef])

  const fit = useCallback(() => handlersRef.current.onChangeView(() => FIT_VIEW), [])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    // React's wheel and touch listeners are passive, so these are attached by hand
    const handleWheel = (e: WheelEvent): void => {
      e.preventDefault()
      zoomBy(wheelZoomFactor(e), pointOf(e))
    }
    // Older Safari ignores touch-action. This also stops the mouse events browsers make up after a touch.
    const handleTouchStart = (e: TouchEvent): void => {
      if (e.cancelable && !isControl(e.target)) e.preventDefault()
    }
    let lastScale = 1
    const handleGestureStart = (e: Event): void => {
      e.preventDefault()
      lastScale = 1
    }
    const handleGestureChange = (e: Event): void => {
      e.preventDefault()
      const { scale, clientX, clientY } = e as SafariGestureEvent
      // On iPhones these come on top of the touches handled below
      if (fingersRef.current.size === 0) zoomBy(scale / lastScale, { x: clientX, y: clientY })
      lastScale = scale
    }
    const active = { passive: false }
    el.addEventListener('wheel', handleWheel, active)
    el.addEventListener('touchstart', handleTouchStart, active)
    el.addEventListener('gesturestart', handleGestureStart, active)
    el.addEventListener('gesturechange', handleGestureChange, active)
    return () => {
      el.removeEventListener('wheel', handleWheel)
      el.removeEventListener('touchstart', handleTouchStart)
      el.removeEventListener('gesturestart', handleGestureStart)
      el.removeEventListener('gesturechange', handleGestureChange)
    }
  }, [containerRef, zoomBy])

  useEffect(() => {
    // Space must still press a button reached with Tab, but not the tool button clicked a moment ago
    let usingTab = false
    let spaceDown = false
    const handlePointer = (): void => { usingTab = false }
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Tab') usingTab = true
      if (e.code !== 'Space') return
      if (e.type === 'keyup') {
        // Otherwise releasing Space clicks the focused button
        if (spaceDown) e.preventDefault()
        spaceDown = false
        setSpaceHeld(false)
        return
      }
      const focused = document.activeElement
      if (!hoveringRef.current || e.ctrlKey || e.metaKey || e.altKey || takesTyping(focused as HTMLElement | null)) return
      if (usingTab && focused && focused !== document.body) return
      e.preventDefault()
      spaceDown = true
      setSpaceHeld(true)
    }
    const handleBlur = (): void => {
      spaceDown = false
      setSpaceHeld(false)
    }
    window.addEventListener('pointerdown', handlePointer, true)
    window.addEventListener('keydown', handleKey)
    window.addEventListener('keyup', handleKey)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('pointerdown', handlePointer, true)
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('keyup', handleKey)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  const startPan = (e: ReactPointerEvent<HTMLElement>): void => {
    activeRef.current = { kind: 'pan', pointerId: e.pointerId, last: pointOf(e) }
    setPanning(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerDownCapture = (e: ReactPointerEvent<HTMLElement>): void => {
    // A new first finger or click means the end of the last one was missed
    if (e.isPrimary && activeRef.current) {
      const missed = activeRef.current
      activeRef.current = null
      setPanning(false)
      if (missed.kind === 'tool') handlersRef.current.onRelease(true)
    }
    if (isControl(e.target)) return
    if (e.pointerType === 'touch') {
      const fingers = fingersRef.current
      if (e.isPrimary) fingers.clear()
      fingers.set(e.pointerId, pointOf(e))
      if (fingers.size > 1) {
        // The crop frame and tools must not see further fingers
        e.stopPropagation()
        if (fingers.size > 2) return
        const [a, b] = [...fingers.values()]
        const active = activeRef.current
        const overlay = active?.kind === 'tool' && handlersRef.current.onPinchStart(performance.now() - active.since)
        const distance = Math.max(1, distanceOf(a, b))
        activeRef.current = { kind: 'pinch', distance, startDistance: distance, middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, overlay }
        setPanning(false)
        lastTapRef.current = null
        for (const id of fingers.keys()) e.currentTarget.setPointerCapture(id)
      }
      return
    }
    if (e.button === 1 || (e.button === 0 && spaceHeld)) {
      e.preventDefault()
      e.stopPropagation()
      startPan(e)
    }
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>): void => {
    if (activeRef.current || e.button !== 0 || !e.isPrimary || isControl(e.target)) return
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur()
    if (handlersRef.current.onPress(pointOf(e), e.pointerType === 'touch')) {
      activeRef.current = { kind: 'tool', pointerId: e.pointerId, since: performance.now() }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (e.pointerType === 'touch') {
      const last = lastTapRef.current
      const at = pointOf(e)
      if (last && performance.now() - last.time < DOUBLE_TAP_MS && distanceOf(last.at, at) < DOUBLE_TAP_DISTANCE) {
        lastTapRef.current = null
        fit()
        return
      }
      lastTapRef.current = { time: performance.now(), at }
    }
    startPan(e)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>): void => {
    const active = activeRef.current
    const at = pointOf(e)
    const fingers = fingersRef.current
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, at)
    if (!active) return
    if (active.kind === 'pinch') {
      const [a, b] = [...fingers.values()]
      if (!a || !b) return
      const distance = Math.max(1, distanceOf(a, b))
      if (active.overlay) {
        handlersRef.current.onPinch(distance / active.startDistance)
        return
      }
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      zoomBy(distance / active.distance, active.middle)
      moveBy(middle.x - active.middle.x, middle.y - active.middle.y)
      activeRef.current = { ...active, distance, middle }
      return
    }
    if (active.pointerId !== e.pointerId) return
    if (active.kind === 'tool') {
      handlersRef.current.onDrag(at)
      return
    }
    moveBy(at.x - active.last.x, at.y - active.last.y)
    activeRef.current = { ...active, last: at }
  }

  const endPointer = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean): void => {
    fingersRef.current.delete(e.pointerId)
    const active = activeRef.current
    if (!active) return
    if (active.kind === 'pinch') {
      // The finger left behind does nothing until it is lifted too
      if (fingersRef.current.size < 2) activeRef.current = null
      return
    }
    if (active.pointerId !== e.pointerId) return
    activeRef.current = null
    setPanning(false)
    if (active.kind === 'tool') handlersRef.current.onRelease(cancelled)
  }

  return {
    zoomBy,
    fit,
    /** For the cursor: 'ready' while Space is held, 'moving' during a pan */
    panState: panning ? 'moving' as const : spaceHeld ? 'ready' as const : null,
    pointerProps: {
      onPointerDownCapture,
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) => endPointer(e, false),
      onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => endPointer(e, true),
      onPointerEnter: () => { hoveringRef.current = true },
      onPointerLeave: () => { hoveringRef.current = false },
    },
  }
}
