import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { drawExport, type ExportSettings } from '../utils/exportImage'

/** Longest side of the copy the preview is drawn from, in canvas pixels */
const COPY_SIZE = 800
/** Largest preview, in CSS pixels */
const MAX_W = 320
const MAX_H = 150

/** Shows through see-through parts, as is usual in photo apps */
const CHECKERS = 'repeating-conic-gradient(#3f3f46 0% 25%, #27272a 0% 50%) 0 0 / 16px 16px'

interface ExportPreviewProps {
  /** The finished photo, or null while it is being prepared */
  photo: HTMLCanvasElement | null
  settings: ExportSettings
  hidden: boolean
  children?: ReactNode
}

/** Exactly what will be saved, small. Stays in view while the choices below it scroll, if the screen has room. */
export function ExportPreview({ photo, settings, hidden, children }: ExportPreviewProps): React.JSX.Element | null {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { size } = settings

  const small = useMemo(() => {
    if (!photo) return null
    const fit = Math.min(1, COPY_SIZE / Math.max(photo.width, photo.height))
    const copy = document.createElement('canvas')
    copy.width = Math.max(1, Math.round(photo.width * fit))
    copy.height = Math.max(1, Math.round(photo.height * fit))
    const ctx = copy.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(photo, 0, 0, copy.width, copy.height)
    }
    return copy
  }, [photo])

  const shown = Math.min(MAX_W / size.w, MAX_H / size.h)

  useEffect(() => {
    if (!canvasRef.current || !small || !photo || hidden) return
    drawExport(canvasRef.current, small, { w: photo.width, h: photo.height }, settings, shown * Math.min(2, window.devicePixelRatio || 1))
  }, [small, photo, settings, shown, hidden])

  if (hidden) return null
  return (
    <div className="[@media(min-height:560px)]:sticky top-0 z-10 px-5 pb-3 bg-zinc-900 border-b border-zinc-800 space-y-2 text-center">
      <div className="flex items-center justify-center" style={{ height: MAX_H }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Preview of the file, ${size.w} by ${size.h} pixels`}
          className={`max-w-full ring-1 ring-zinc-700 ${small ? '' : 'animate-pulse'}`}
          style={{ width: Math.max(1, size.w * shown), height: Math.max(1, size.h * shown), background: CHECKERS }}
        />
      </div>
      {children}
    </div>
  )
}
