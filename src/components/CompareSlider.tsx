import React, { useState, useRef, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { previewAtUsualSize } from '../utils/previewPixels'
import { useDialog } from '../utils/useDialog'

interface CompareSliderProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  /** The unedited photo, cropped and turned like the preview */
  getOriginal: () => Promise<HTMLCanvasElement>
  visible: boolean
  onClose: () => void
}

export function CompareSlider({ canvasRef, getOriginal, visible, onClose }: CompareSliderProps) {
  const [position, setPosition] = useState<number>(50)
  const [images, setImages] = useState<{ edited: string; original: string; width: string } | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const isDragging = useRef<boolean>(false)

  useDialog(panelRef, onClose)

  useEffect(() => {
    if (!visible) return
    let stale = false
    const canvas = canvasRef.current
    if (canvas) {
      const edited = previewAtUsualSize(canvas).toDataURL('image/png')
      // As large as in the editor, which enlarges small photos
      const width = `min(${canvas.offsetWidth}px, 90vw, ${(75 * canvas.offsetWidth) / canvas.offsetHeight}vh)`
      getOriginal().then(
        (original) => { if (!stale) setImages({ edited, original: original.toDataURL('image/png'), width }) },
        () => { if (!stale) onClose() },
      )
    }
    return () => {
      stale = true
      setImages(null)
      setPosition(50)
    }
  }, [visible, canvasRef, getOriginal, onClose])

  const getPosition = useCallback((clientX: number): number => {
    const container = containerRef.current
    if (!container) return 50
    const rect = container.getBoundingClientRect()
    const x = clientX - rect.left
    return Math.min(100, Math.max(0, (x / rect.width) * 100))
  }, [])

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    isDragging.current = true
    setPosition(getPosition(e.clientX))
    containerRef.current?.setPointerCapture(e.pointerId)
  }, [getPosition])

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging.current) return
    setPosition(getPosition(e.clientX))
  }, [getPosition])

  const handlePointerUp = useCallback(() => {
    isDragging.current = false
  }, [])

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label="Compare original and edited photo"
      tabIndex={-1}
      className="fixed inset-0 z-[60] flex items-center justify-center outline-none"
    >
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      {images && <div
        ref={containerRef}
        className="relative select-none overflow-hidden rounded-lg shadow-2xl"
        style={{ touchAction: 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={position}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPosition(Number(e.target.value))}
          aria-label="How much of the original to show"
          aria-valuetext={`${Math.round(position)}% original`}
          className="sr-only peer"
        />
        <img
          src={images.edited}
          alt="Edited"
          draggable={false}
          className="block h-auto max-w-none"
          style={{ width: images.width }}
        />

        <img
          src={images.original}
          alt="Original"
          draggable={false}
          className="absolute inset-0 w-full h-full"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        />

        <div
          className="group absolute top-0 bottom-0 w-0.5 bg-white/90 pointer-events-none peer-focus-visible:w-1.5 peer-focus-visible:bg-indigo-300"
          style={{ left: `${position}%`, transform: 'translateX(-50%)' }}
        >
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center pointer-events-none">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-zinc-700">
              <path d="M7 4L3 10L7 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M13 4L17 10L13 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        </div>

        <div className="absolute top-3 left-3 px-2 py-1 rounded bg-black/60 text-white text-xs font-medium pointer-events-none">
          Original
        </div>
        <div className="absolute top-3 right-3 px-2 py-1 rounded bg-black/60 text-white text-xs font-medium pointer-events-none">
          Edited
        </div>
      </div>}

      <button
        onClick={onClose}
        aria-label="Close"
        className="absolute dialog-corner z-50 w-10 h-10 flex items-center justify-center rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors text-lg"
        title="Close (Esc)"
      >
        ×
      </button>
    </div>,
    document.body
  )
}
