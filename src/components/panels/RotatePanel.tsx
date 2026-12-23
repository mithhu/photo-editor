import { optionClass } from './panelUtils'
import type { PanelProps } from './types'

export function RotatePanel({ editState, applyChange, compact }: PanelProps) {
  // Flips are stored for the upright photo; on its side, left-right on screen is its top-bottom
  const sideways = Math.round(editState.rotation / 90) % 2 !== 0
  const [across, down] = sideways ? (['flipV', 'flipH'] as const) : (['flipH', 'flipV'] as const)
  const rotate = (degrees: number) => applyChange((s) => ({ ...s, rotation: (s.rotation + degrees + 360) % 360 }))
  const buttonClass = `py-2 rounded-lg ${compact ? 'text-sm' : 'transition-colors'}`

  return (
    <div className={`grid gap-2 ${compact ? 'grid-cols-4 mt-2' : 'grid-cols-2'}`}>
      <button onClick={() => rotate(-90)} aria-label="Rotate left 90 degrees" className={`${buttonClass} ${optionClass(false)}`}>↺ -90°</button>
      <button onClick={() => rotate(90)} aria-label="Rotate right 90 degrees" className={`${buttonClass} ${optionClass(false)}`}>↻ 90°</button>
      <button
        onClick={() => applyChange((s) => ({ ...s, [across]: !s[across] }))}
        aria-label="Flip horizontally"
        aria-pressed={editState[across]}
        className={`${buttonClass} ${optionClass(editState[across], compact)}`}
      >
        {compact ? '↔' : '↔ Flip H'}
      </button>
      <button
        onClick={() => applyChange((s) => ({ ...s, [down]: !s[down] }))}
        aria-label="Flip vertically"
        aria-pressed={editState[down]}
        className={`${buttonClass} ${optionClass(editState[down], compact)}`}
      >
        {compact ? '↕' : '↕ Flip V'}
      </button>
    </div>
  )
}
