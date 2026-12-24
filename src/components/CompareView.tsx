import { useEffect, useRef, useState } from 'react'

interface CompareViewProps {
  edited: string
  original: string
  /** CSS width; the height follows from the photo */
  width: string
  className?: string
  /** Starts with the original and slides to the middle, to show what changed */
  reveal?: boolean
}

const START = 50

/** The original and the edited photo in one, with a line to drag between them */
export function CompareView({ edited, original, width, className = '', reveal = false }: CompareViewProps): React.JSX.Element {
  const [position, setPosition] = useState<number>(reveal ? 100 : START)
  const [sliding, setSliding] = useState<boolean>(reveal)
  const containerRef = useRef<HTMLDivElement>(null)
  const isDragging = useRef<boolean>(false)

  useEffect(() => {
    if (!reveal) return
    // The browser has to draw the starting position first
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setPosition(START)))
    return () => cancelAnimationFrame(frame)
  }, [reveal])

  const moveTo = (value: number): void => {
    setSliding(false)
    setPosition(value)
  }

  const follow = (clientX: number): void => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (rect) moveTo(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)))
  }

  const slide = sliding ? 'motion-safe:transition-all motion-safe:duration-700 motion-safe:ease-in-out' : ''

  return (
    <div
      ref={containerRef}
      className={`relative select-none overflow-hidden cursor-ew-resize ${className}`}
      // Sideways is ours; up and down still scrolls the page
      style={{ touchAction: 'pan-y' }}
      onPointerDown={(e) => {
        e.preventDefault()
        isDragging.current = true
        follow(e.clientX)
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => { if (isDragging.current) follow(e.clientX) }}
      onPointerUp={() => { isDragging.current = false }}
      onPointerCancel={() => { isDragging.current = false }}
    >
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={position}
        onChange={(e) => moveTo(Number(e.target.value))}
        aria-label="How much of the original to show"
        aria-valuetext={`${Math.round(position)}% original`}
        className="sr-only peer"
      />
      <img src={edited} alt="Edited" draggable={false} className="block h-auto max-w-none" style={{ width }} />
      <img
        src={original}
        alt="Original"
        draggable={false}
        className={`absolute inset-0 w-full h-full ${slide}`}
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      />

      <div
        className={`group absolute top-0 bottom-0 w-0.5 bg-white/90 pointer-events-none peer-focus-visible:w-1.5 peer-focus-visible:bg-indigo-300 ${slide}`}
        style={{ left: `${position}%`, transform: 'translateX(-50%)' }}
      >
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center pointer-events-none">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-zinc-700" aria-hidden>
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
    </div>
  )
}
