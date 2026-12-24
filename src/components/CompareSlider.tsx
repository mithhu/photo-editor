import React, { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { previewAtUsualSize } from '../utils/previewPixels'
import { useDialog } from '../utils/useDialog'
import { CompareView } from './CompareView'

interface CompareSliderProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>
  /** The unedited photo, cropped and turned like the preview */
  getOriginal: () => Promise<HTMLCanvasElement>
  visible: boolean
  onClose: () => void
}

export function CompareSlider({ canvasRef, getOriginal, visible, onClose }: CompareSliderProps) {
  const [images, setImages] = useState<{ edited: string; original: string; width: string } | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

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
    }
  }, [visible, canvasRef, getOriginal, onClose])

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

      {images && <CompareView edited={images.edited} original={images.original} width={images.width} className="rounded-lg shadow-2xl" />}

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
