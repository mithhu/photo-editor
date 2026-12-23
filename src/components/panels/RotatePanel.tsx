import { optionClass } from './panelUtils'
import type { PanelProps } from './types'

export function RotatePanel({ editState, applyChange, compact }: PanelProps) {
  const { flipH, flipV } = editState
  const rotate = (degrees: number) => applyChange((s) => ({ ...s, rotation: (s.rotation + degrees + 360) % 360 }))
  const buttonClass = `py-2 rounded-lg ${compact ? 'text-sm' : 'transition-colors'}`

  return (
    <div className={`grid gap-2 ${compact ? 'grid-cols-4 mt-2' : 'grid-cols-2'}`}>
      <button onClick={() => rotate(-90)} className={`${buttonClass} ${optionClass(false)}`}>↺ -90°</button>
      <button onClick={() => rotate(90)} className={`${buttonClass} ${optionClass(false)}`}>↻ 90°</button>
      <button
        onClick={() => applyChange((s) => ({ ...s, flipH: !s.flipH }))}
        className={`${buttonClass} ${optionClass(flipH, compact)}`}
      >
        {compact ? '↔' : '↔ Flip H'}
      </button>
      <button
        onClick={() => applyChange((s) => ({ ...s, flipV: !s.flipV }))}
        className={`${buttonClass} ${optionClass(flipV, compact)}`}
      >
        {compact ? '↕' : '↕ Flip V'}
      </button>
    </div>
  )
}
