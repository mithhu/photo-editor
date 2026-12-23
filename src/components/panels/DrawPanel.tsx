import type { ChangeEvent } from 'react'
import type { EditState, SelectionCommand } from '../../types'
import { toolSize, toolSizes } from '../../state/toolSize'
import { Slider } from '../Slider'
import { DRAWING_TOOLS } from './drawingTools'
import { actionClass, optionClass } from './panelUtils'
import type { PanelProps } from './types'
import { WandPanel } from './WandPanel'

interface DrawPanelProps extends PanelProps {
  selectionMask: EditState['selectionMask']
  onEditSelection: (op: SelectionCommand) => void
}

export function DrawPanel({ editState, selectionMask, onEditSelection, ...edit }: DrawPanelProps) {
  const { applyChange, applySliderChange, compact } = edit
  const { drawingMode, brushColor, brushOpacity, brushStrokes, pickedColor, healSource } = editState
  const size = toolSizes(drawingMode)
  const infoBox = `bg-zinc-800/60 rounded-lg border border-zinc-700/50 ${compact ? 'p-2' : 'mb-4 p-3'}`

  const brushColorInput = (
    <input
      type="color"
      aria-label="Brush color"
      value={brushColor}
      onChange={(e: ChangeEvent<HTMLInputElement>) => applyChange({ brushColor: e.target.value })}
      className={`rounded cursor-pointer border border-zinc-700 ${compact ? 'w-10 h-10 shrink-0' : 'w-8 h-8'}`}
    />
  )
  const wandPanel = drawingMode === 'wand' && (
    <WandPanel editState={editState} {...edit} selectionMask={selectionMask} onEditSelection={onEditSelection} />
  )

  return (
    <div className={compact ? 'space-y-3' : ''}>
      <div role="group" aria-label="Drawing tools" className={compact ? 'flex gap-1' : 'grid grid-cols-3 gap-2 mb-4'}>
        {DRAWING_TOOLS.map((tool) => {
          const isActive = drawingMode === tool.id
          const handleClick = () => applyChange({ drawingMode: isActive ? null : tool.id, ...tool.clears })
          return compact ? (
            <button
              key={tool.id}
              onClick={handleClick}
              aria-pressed={isActive}
              title={tool.compactTitle}
              aria-label={tool.compactTitle}
              className={`rounded-lg ${tool.compactIcon ? 'text-sm shrink-0 w-10 h-10' : 'text-xs flex-1 h-10'} ${optionClass(isActive, true)}`}
            >
              {tool.compactIcon ?? tool.label}
            </button>
          ) : (
            <button
              key={tool.id}
              onClick={handleClick}
              aria-pressed={isActive}
              title={tool.label}
              className={`flex flex-col items-center gap-1 py-2.5 rounded-lg transition-colors ${
                isActive ? 'bg-indigo-500 text-white font-medium' : optionClass(false)
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                {tool.icon}
              </svg>
              <span className="text-[10px]">{tool.label}</span>
            </button>
          )
        })}
        {compact && drawingMode === 'brush' && brushColorInput}
      </div>

      {!compact && wandPanel}
      {pickedColor && (
        <div className={`flex items-center ${compact ? 'gap-2' : 'gap-3'} ${infoBox}`}>
          <span
            className={`border border-zinc-600 shrink-0 ${compact ? 'w-6 h-6 rounded' : 'w-8 h-8 rounded-lg'}`}
            style={{ background: pickedColor }}
          />
          <div className="flex-1 min-w-0">
            <span className={`font-mono text-zinc-200 ${compact ? 'block text-xs' : 'text-sm'}`}>{pickedColor}</span>
            {!compact && <p className="text-[10px] text-zinc-500 mt-0.5">Copied to clipboard</p>}
          </div>
          <button
            onClick={() => applyChange({ brushColor: pickedColor })}
            className={`text-indigo-400 hover:text-indigo-300 shrink-0 ${compact ? 'text-[10px]' : 'text-xs'}`}
          >
            Use as brush
          </button>
        </div>
      )}
      {drawingMode === 'eraser' && (
        <div className={infoBox}>
          <p className="text-xs text-zinc-400">
            {brushStrokes?.length > 0 ? '' : 'There is nothing drawn yet. '}
            Rubs out what you drew with Brush or Blur, never the photo. To cut out part of the photo, select it with Wand and choose Delete.
          </p>
        </div>
      )}
      {drawingMode === 'heal' && (
        <div className={infoBox}>
          <p className={`text-xs text-zinc-400 ${compact ? '' : 'mb-1'}`}>
            {healSource
              ? compact ? 'Source set — tap & drag to heal' : 'Source set — click & drag on the area to heal'
              : compact ? 'Tap on the image to set source' : 'Click on the image to set the source point'}
          </p>
          {healSource && (
            <button
              onClick={() => applyChange({ healSource: null })}
              className="mt-1 text-xs text-indigo-400 hover:text-indigo-300"
            >
              Reset source
            </button>
          )}
        </div>
      )}
      {drawingMode === 'remove' && (
        <div className={infoBox}>
          <p className="text-xs text-zinc-400">
            Paint over all of something in one go, then let go. Works best on small things against simple backgrounds.
          </p>
        </div>
      )}
      {compact && wandPanel}

      {!compact && drawingMode === 'brush' && (
        <div className="flex items-center gap-3 mb-4">
          <span className="text-sm text-zinc-400">Color</span>
          {brushColorInput}
          <button
            onClick={() => applyChange({ drawingMode: 'picker' })}
            className="w-8 h-8 flex items-center justify-center bg-zinc-700 hover:bg-zinc-600 rounded border border-zinc-600 text-sm"
            title="Pick color from image"
            aria-label="Pick color from image"
          >
            💧
          </button>
          <span className="text-xs text-zinc-500">{brushColor}</span>
        </div>
      )}
      <div className={compact ? 'space-y-3' : 'space-y-4'}>
        <Slider label="Size" value={toolSize(editState)} onChange={(v: number) => applySliderChange(size.key, v)} min={size.min} max={size.max} step={1} defaultValue={size.key === 'brushSize' ? size.initial : toolSize(editState)} unit="px" />
        <Slider label="Opacity" value={brushOpacity} onChange={(v: number) => applySliderChange('brushOpacity', v)} min={0.1} max={1} step={0.05} defaultValue={1} />
      </div>
      {brushStrokes?.length > 0 && (
        <button
          onClick={() => applyChange({ brushStrokes: [] })}
          className={`w-full ${compact ? '' : 'mt-4'} ${actionClass(compact)}`}
        >
          Clear All Drawings
        </button>
      )}
    </div>
  )
}
