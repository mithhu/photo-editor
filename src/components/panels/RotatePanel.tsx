import { optionClass } from './panelUtils'
import type { PanelProps } from './types'

export function RotatePanel({ editState, applyChange, compact }: PanelProps) {
  const { flipH, flipV } = editState
  const rotate = (degrees: number) => applyChange((s) => ({ ...s, rotation: (s.rotation + degrees + 360) % 360 }))
  const buttonClass = `py-2 rounded-lg ${compact ? 'text-sm' : 'transition-colors'}`

  return (
    <div className={`grid gap-2 ${compact ? 'grid-cols-4 mt-2' : 'grid-cols-2'}`}>
      <button onClick={() => rotate(-90)} aria-label="Rotate left 90 degrees" className={`${buttonClass} ${optionClass(false)}`}>↺ -90°</button>
      <button onClick={() => rotate(90)} aria-label="Rotate right 90 degrees" className={`${buttonClass} ${optionClass(false)}`}>↻ 90°</button>
      <button
        onClick={() => applyChange((s) => ({ ...s, flipH: !s.flipH }))}
        aria-label="Flip horizontally"
        aria-pressed={flipH}
        className={`${buttonClass} ${optionClass(flipH, compact)}`}
      >
        {compact ? '↔' : '↔ Flip H'}
      </button>
      <button
        onClick={() => applyChange((s) => ({ ...s, flipV: !s.flipV }))}
        aria-label="Flip vertically"
        aria-pressed={flipV}
        className={`${buttonClass} ${optionClass(flipV, compact)}`}
      >
        {compact ? '↕' : '↕ Flip V'}
      </button>
    </div>
  )
}
