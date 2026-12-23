import type { ChangeEvent } from 'react'
import { TEXT_OVERLAY_FONTS } from '../../constants'
import type { EditState, TextOverlay } from '../../types'
import { Slider } from '../Slider'
import type { PanelProps } from './types'

interface TextListProps extends PanelProps {
  expandedId: string | null
  onExpandedChange: (id: string | null) => void
}

interface TextRowProps {
  overlay: TextOverlay
  isExpanded: boolean
  onToggleExpanded: () => void
  onUpdate: (patch: Partial<TextOverlay>) => void
  /** For sliders, the colour picker and typing, which fire many times per edit */
  onLiveUpdate: (patch: Partial<TextOverlay>) => void
  onRemove: () => void
}

const styleButtonClass = (active: boolean): string =>
  `px-2 py-1 text-xs rounded ${active ? 'bg-indigo-500 text-zinc-900' : 'bg-zinc-700 text-zinc-300'}`

function TextRow({ overlay: t, isExpanded, onToggleExpanded, onUpdate, onLiveUpdate, onRemove }: TextRowProps) {
  const isBold = t.fontWeight === 'bold'
  const isItalic = t.fontStyle === 'italic'

  return (
    <div className="border border-zinc-700 rounded-lg p-2">
      <div className="flex gap-2 items-center">
        <textarea
          rows={(t.text ?? '').split('\n').length}
          value={t.text ?? ''}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onLiveUpdate({ text: e.target.value })}
          className="flex-1 min-w-0 resize-none bg-zinc-800 px-2 py-1 rounded text-sm text-zinc-200"
          placeholder="Text"
        />
        <button onClick={onToggleExpanded} className="text-xs text-zinc-400 hover:text-zinc-200" title="Settings">
          ⚙
        </button>
        <button onClick={onRemove} className="text-red-400 hover:text-red-300 text-xs">
          ×
        </button>
      </div>
      {isExpanded && (
        <div className="mt-2 space-y-2">
          <div className="flex gap-2">
            <select
              value={t.fontFamily || 'sans-serif'}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => onUpdate({ fontFamily: e.target.value })}
              className="flex-1 bg-zinc-800 text-sm text-zinc-200 rounded px-2 py-1"
            >
              {TEXT_OVERLAY_FONTS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
            <input
              type="color"
              value={t.color ?? '#ffffff'}
              onChange={(e: ChangeEvent<HTMLInputElement>) => onLiveUpdate({ color: e.target.value })}
              className="w-8 h-8 rounded cursor-pointer"
            />
          </div>
          <div className="flex gap-1">
            <button onClick={() => onUpdate({ fontWeight: isBold ? 'normal' : 'bold' })} className={styleButtonClass(isBold)}>
              <b>B</b>
            </button>
            <button onClick={() => onUpdate({ fontStyle: isItalic ? 'normal' : 'italic' })} className={styleButtonClass(isItalic)}>
              <i>I</i>
            </button>
            <button onClick={() => onUpdate({ textShadow: !t.textShadow })} className={styleButtonClass(t.textShadow)}>
              Shadow
            </button>
          </div>
          <Slider label="Size" value={t.fontSize ?? 32} onChange={(v: number) => onLiveUpdate({ fontSize: Math.round(v) })} min={8} max={200} step={1} defaultValue={32} unit="px" />
          <Slider label="Opacity" value={t.opacity ?? 1} onChange={(v: number) => onLiveUpdate({ opacity: v })} min={0.1} max={1} step={0.05} defaultValue={1} />
          <Slider label="X Position" value={t.x ?? 0.5} onChange={(v: number) => onLiveUpdate({ x: v })} min={0} max={1} step={0.01} defaultValue={0.5} />
          <Slider label="Y Position" value={t.y ?? 0.5} onChange={(v: number) => onLiveUpdate({ y: v })} min={0} max={1} step={0.01} defaultValue={0.5} />
          <Slider label="Rotation" value={t.rotation ?? 0} onChange={(v: number) => onLiveUpdate({ rotation: v })} min={-180} max={180} step={1} defaultValue={0} unit="deg" />
        </div>
      )}
    </div>
  )
}

/** Edit, restyle or delete each text on the photo */
export function TextList({ editState, applyChange, applyNestedSliderChange, expandedId, onExpandedChange, compact }: TextListProps) {
  const overlays = editState.textOverlays || []
  if (overlays.length === 0) return null

  const patchText = (index: number, patch: Partial<TextOverlay>) => (s: EditState): EditState => ({
    ...s,
    textOverlays: s.textOverlays.map((o, j) => (j === index ? { ...o, ...patch } : o)),
  })

  return (
    <div className={compact ? 'space-y-3' : 'mt-4 space-y-2 max-h-64 overflow-y-auto'}>
      {overlays.map((t, i) => (
        <TextRow
          key={t.id ?? i}
          overlay={t}
          isExpanded={expandedId === t.id}
          onToggleExpanded={() => onExpandedChange(expandedId === t.id ? null : t.id)}
          onUpdate={(patch) => applyChange(patchText(i, patch))}
          onLiveUpdate={(patch) => applyNestedSliderChange(patchText(i, patch))}
          onRemove={() => applyChange((s) => ({ ...s, textOverlays: s.textOverlays.filter((_, j) => j !== i) }))}
        />
      ))}
    </div>
  )
}
