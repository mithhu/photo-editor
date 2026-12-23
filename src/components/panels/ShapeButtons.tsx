import { SHAPES } from './config'
import { PILL_ROW } from './panelUtils'
import type { PanelProps } from './types'

export function ShapeButtons({ applyChange, compact }: Pick<PanelProps, 'applyChange' | 'compact'>) {
  const addShape = (type: string) =>
    applyChange((s) => ({
      ...s,
      shapeOverlays: [...(s.shapeOverlays || []), { id: Date.now(), type, x: 0.5, y: 0.5, size: 40, color: '#ffffff', rotation: 0 }],
    }))

  return (
    <div className={compact ? PILL_ROW : 'grid grid-cols-3 gap-2 mb-4'}>
      {SHAPES.map(({ type, icon }) => (
        <button
          key={type}
          onClick={() => addShape(type)}
          aria-label={`Add ${type.replace('-', ' ')}`}
          className={`text-lg bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg ${compact ? 'shrink-0 w-10 h-10' : 'py-2 transition-colors'}`}
        >
          {icon}
        </button>
      ))}
    </div>
  )
}
