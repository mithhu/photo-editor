import type { EditState, SelectionCommand } from '../../types'
import { featherMask } from '../../utils/magicWand'
import { Slider } from '../Slider'
import { SELECTION_ACTIONS } from './config'
import type { PanelProps } from './types'

const FEATHER_RADIUS = 4
const ACTION_BUTTON = 'py-1.5 text-xs bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg transition-colors'

interface WandPanelProps extends PanelProps {
  selectionMask: EditState['selectionMask']
  onEditSelection: (op: SelectionCommand) => void
}

/** Magic wand tolerance and the actions for the current selection */
export function WandPanel({ editState, selectionMask, applyChange, applySliderChange, onEditSelection, compact }: WandPanelProps) {
  const { selectionSize, wandTolerance } = editState
  // A mask is unusable without its dimensions, so treat that as no selection
  const selection = selectionMask && selectionSize ? { mask: new Uint8Array(selectionMask), size: selectionSize } : null

  let hint = compact ? 'Tap to select a color region' : 'Click on the image to select a color region'
  if (selection) hint = compact ? 'Selection active — tap to reselect' : 'Selection active — click elsewhere to reselect'

  return (
    <div className={`bg-zinc-800/60 rounded-lg border border-zinc-700/50 ${compact ? 'p-2 space-y-2 mb-2' : 'mb-4 p-3 space-y-3'}`}>
      <p className="text-xs text-zinc-400">{hint}</p>
      <Slider label="Tolerance" value={wandTolerance ?? 32} onChange={(v: number) => applySliderChange('wandTolerance', v)} min={1} max={100} step={1} defaultValue={32} />
      {selection && (
        <div className="space-y-2">
          <div className={`grid ${compact ? 'grid-cols-3 gap-1' : 'grid-cols-2 gap-1.5'}`}>
            <button
              onClick={() => applyChange({ selectionMask: selection.mask.map((v) => (v >= 128 ? 0 : 255)).buffer })}
              className={ACTION_BUTTON}
            >
              Invert
            </button>
            <button
              onClick={() => applyChange({ selectionMask: featherMask(selection.mask, selection.size.w, selection.size.h, FEATHER_RADIUS).buffer })}
              className={ACTION_BUTTON}
            >
              Feather
            </button>
            {SELECTION_ACTIONS.map(({ op, label, compactLabel }) => (
              <button key={op} onClick={() => onEditSelection(op)} className={ACTION_BUTTON}>
                {compact ? compactLabel : label}
              </button>
            ))}
          </div>
          <button
            onClick={() => applyChange({ selectionMask: null, selectionSize: null })}
            className="w-full py-1.5 text-xs bg-red-900/40 hover:bg-red-900/60 text-red-400 rounded-lg transition-colors"
          >
            Clear selection
          </button>
        </div>
      )}
    </div>
  )
}
