import { isFitted, type View } from '../state/viewTransform'

const STEP = 1.25
const BUTTON = 'h-8 text-zinc-300 hover:text-white hover:bg-zinc-700 transition-colors'

interface ZoomControlsProps {
  view: View
  onZoom: (factor: number) => void
  onFit: () => void
}

/** Zoom level over the canvas. On phones it only appears once the photo is zoomed. */
export function ZoomControls({ view, onZoom, onFit }: ZoomControlsProps): React.JSX.Element {
  const fitted = isFitted(view)
  return (
    <div
      className={`absolute z-20 right-2 top-2 lg:top-auto lg:right-4 lg:bottom-4 ${fitted ? 'hidden lg:flex' : 'flex'} items-center rounded-lg overflow-hidden bg-zinc-900/80 border border-zinc-700/60 backdrop-blur-sm text-xs select-none`}
    >
      <button type="button" onClick={() => onZoom(1 / STEP)} title="Zoom out" aria-label="Zoom out" className={`w-8 text-base ${BUTTON}`}>−</button>
      <button
        type="button"
        onClick={onFit}
        disabled={fitted}
        title="Fit photo to screen"
        className={`px-2 tabular-nums ${BUTTON} disabled:text-zinc-500 disabled:hover:bg-transparent`}
      >
        {fitted ? 'Fit' : `${Math.round(view.zoom * 100)}% · Fit`}
      </button>
      <button type="button" onClick={() => onZoom(STEP)} title="Zoom in" aria-label="Zoom in" className={`w-8 text-base ${BUTTON}`}>+</button>
    </div>
  )
}
