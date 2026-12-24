import { useId, useRef, useState, type ReactNode } from 'react'
import { FILTER_PRESETS } from '../constants'
import { useKeepPhotoInView } from '../hooks/useKeepPhotoInView'
import { ErrorBoundary } from './ErrorBoundary'
import { CropPanel } from './panels/CropPanel'
import { RotatePanel } from './panels/RotatePanel'
import { patchGroup } from './panels/panelUtils'
import { fromShown, SIMPLE_ADJUSTMENTS, SIMPLE_FILTERS, toShown, type SimpleAdjustment } from './panels/simpleTools'
import type { EditorPanelsProps, PanelProps } from './panels/types'
import { usePanelState } from './panels/usePanelState'
import { Slider } from './Slider'

const TABS = [
  { id: 'adjust', label: 'Adjust', icon: '◐' },
  { id: 'filters', label: 'Filters', icon: '✦' },
  { id: 'crop', label: 'Crop', icon: '⬡' },
] as const
type Tab = (typeof TABS)[number]['id']

export interface SimpleToolsProps extends EditorPanelsProps {
  onAutoEnhance: () => void
  onMoreTools: () => void
  /** At the bottom of a phone screen instead of beside the photo */
  compact?: boolean
}

function AdjustmentSlider({ adjustment, editState, applySliderChange }: PanelProps & { adjustment: SimpleAdjustment }) {
  const { key, label, oneWay } = adjustment
  return (
    <Slider
      label={label}
      value={toShown(adjustment, editState[key])}
      onChange={(shown) => applySliderChange(key, fromShown(adjustment, shown))}
      min={oneWay ? 0 : -100}
      max={100}
      step={1}
      defaultValue={0}
      unit="raw"
    />
  )
}

function AdjustTab({ onAuto, ...edit }: PanelProps & { onAuto: () => void }) {
  const { editState, compact } = edit
  const [chosen, setChosen] = useState<SimpleAdjustment>(SIMPLE_ADJUSTMENTS[0])

  if (!compact) {
    return (
      <div className="space-y-4">
        <button onClick={onAuto} className="w-full py-2 text-sm font-medium rounded-lg bg-zinc-700 hover:bg-zinc-600 text-zinc-100 transition-colors">
          Auto
        </button>
        {SIMPLE_ADJUSTMENTS.map((adjustment) => <AdjustmentSlider key={adjustment.key} {...edit} adjustment={adjustment} />)}
      </div>
    )
  }

  const round = 'w-12 h-12 flex items-center justify-center rounded-full border text-sm tabular-nums'
  return (
    <>
      <div role="group" aria-label="Adjustments" className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
        <button onClick={onAuto} className="shrink-0 w-16 flex flex-col items-center gap-1 text-zinc-300">
          <span aria-hidden className={`${round} border-zinc-600`}>✨</span>
          <span className="text-[11px]">Auto</span>
        </button>
        {SIMPLE_ADJUSTMENTS.map((adjustment) => {
          const shown = toShown(adjustment, editState[adjustment.key])
          const active = adjustment === chosen
          return (
            <button
              key={adjustment.key}
              onClick={() => setChosen(adjustment)}
              aria-pressed={active}
              className={`shrink-0 w-16 flex flex-col items-center gap-1 ${active ? 'text-white' : 'text-zinc-400'}`}
            >
              <span aria-hidden className={`${round} ${active ? 'border-indigo-400 bg-indigo-500/20' : shown !== 0 ? 'border-indigo-400/60' : 'border-zinc-600'}`}>
                {shown === 0 ? adjustment.icon : shown}
              </span>
              <span className="text-[11px]">{adjustment.label}</span>
            </button>
          )
        })}
      </div>
      <AdjustmentSlider {...edit} adjustment={chosen} />
    </>
  )
}

function FiltersTab({ previews, ...edit }: PanelProps & { previews: Record<string, string> }) {
  const { editState, applyChange, applySliderChange, compact } = edit
  // A filter picked with the other tools is shown here too
  const ids = SIMPLE_FILTERS.includes(editState.preset) ? SIMPLE_FILTERS : [...SIMPLE_FILTERS, editState.preset]
  const filters = ids.map((id) => FILTER_PRESETS.find((p) => p.id === id)).filter((p) => p !== undefined)

  return (
    <>
      <div role="group" aria-label="Filters" className={compact ? 'flex gap-3 overflow-x-auto p-1 pb-2 scrollbar-none' : 'grid grid-cols-3 gap-3'}>
        {filters.map(({ id, name }) => {
          const active = editState.preset === id
          return (
            <button
              key={id}
              aria-pressed={active}
              onClick={() => { if (!active) applyChange({ preset: id, filterStrength: 1 }) }}
              className={`flex flex-col items-center gap-1 ${compact ? 'shrink-0 w-16' : ''} ${active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
            >
              <span className={`block w-16 h-16 rounded-lg overflow-hidden bg-zinc-700 ${active ? 'ring-2 ring-indigo-400' : ''}`}>
                {previews[id] && <img src={previews[id]} alt="" draggable={false} className="w-full h-full object-cover" />}
              </span>
              <span className="text-[11px] text-center">{id === 'none' ? 'Original' : name}</span>
            </button>
          )
        })}
      </div>
      <div className={compact ? '' : 'mt-5'}>
        <Slider
          label="Strength"
          value={editState.preset === 'none' ? 0 : Math.round(editState.filterStrength * 100)}
          onChange={(v) => applySliderChange('filterStrength', v / 100)}
          min={0}
          max={100}
          step={1}
          defaultValue={editState.preset === 'none' ? 0 : 100}
          unit="raw"
          disabled={editState.preset === 'none'}
        />
      </div>
    </>
  )
}

function StraightenSlider({ editState, applyNestedSliderChange }: PanelProps) {
  const { perspective } = editState
  const isTilted = perspective.horizontal !== 0 || perspective.vertical !== 0 || perspective.rotation !== 0
  return (
    <div className="mt-4">
      <Slider
        label="Straighten"
        value={perspective.rotation}
        onChange={(rotation) => patchGroup(applyNestedSliderChange, 'perspective', {
          rotation,
          // As in TransformPanel: only a tilt from an older project keeps its empty corners
          ...(perspective.fill === undefined && !isTilted ? { fill: true } : {}),
        })}
        min={-45}
        max={45}
        step={0.5}
        defaultValue={0}
        unit="deg"
      />
    </div>
  )
}

/** The few tools most photos need. The rest is behind "More tools". */
export function SimpleTools(props: SimpleToolsProps) {
  const { applyChange, applySliderChange, applyNestedSliderChange, imageSrc, canvasRef, onAutoEnhance, onMoreTools, compact } = props
  const [tab, setTab] = useState<Tab>('filters')
  const id = useId()
  const sheetRef = useRef<HTMLDivElement>(null)
  useKeepPhotoInView(sheetRef, !!compact, canvasRef)
  const state = usePanelState(imageSrc, props.getUnedited, props.onApplyChange)
  const { selectionMask: _mask, ...editState } = props.editState
  const edit = { editState, applyChange, applySliderChange, applyNestedSliderChange, compact }

  const chooseTab = (next: Tab): void => {
    setTab(next)
    if (next !== 'crop' && editState.drawingMode === 'crop') applyChange({ drawingMode: null })
  }

  const contents: Record<Tab, ReactNode> = {
    adjust: <AdjustTab {...edit} onAuto={onAutoEnhance} />,
    filters: <FiltersTab {...edit} previews={state.filterPreviews.previews} />,
    crop: (
      <CropPanel {...edit} portraitCrop={state.portraitCrop} hasImage={!!imageSrc}>
        <div className={compact ? '' : 'mt-4'}><RotatePanel {...edit} /></div>
        <StraightenSlider {...edit} />
      </CropPanel>
    ),
  }

  const tabs = (
    <div role="group" aria-label="Tools" className={compact ? 'flex flex-1 justify-around' : 'flex gap-1 p-1 rounded-xl bg-zinc-800'}>
      {TABS.map(({ id: tabId, label, icon }) => (
        <button
          key={tabId}
          onClick={() => chooseTab(tabId)}
          aria-pressed={tab === tabId}
          aria-controls={`${id}-panel`}
          className={compact
            ? `flex flex-col items-center gap-0.5 px-3 py-1 ${tab === tabId ? 'text-indigo-300' : 'text-zinc-400'}`
            : `flex-1 py-1.5 text-sm rounded-lg transition-colors ${tab === tabId ? 'bg-zinc-600 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
        >
          {compact && <span aria-hidden className="text-lg leading-none">{icon}</span>}
          <span className={compact ? 'text-[11px]' : ''}>{label}</span>
        </button>
      ))}
    </div>
  )
  const panel = (
    <div id={`${id}-panel`} role="region" aria-label={TABS.find((t) => t.id === tab)!.label}>
      <ErrorBoundary onClose={() => setTab('filters')}>{contents[tab]}</ErrorBoundary>
    </div>
  )

  if (compact) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden touch-targets">
        <div ref={sheetRef} className="safe-area-x bg-zinc-900 border-t border-zinc-800 max-h-[45vh] overflow-y-auto overscroll-contain">
          <div className="px-4 py-3">{panel}</div>
        </div>
        <nav aria-label="Editing tools" className="bg-zinc-900 border-t border-zinc-800 safe-area-bottom safe-area-x">
          <div className="flex py-2">
            {tabs}
            <button onClick={onMoreTools} className="flex flex-col items-center gap-0.5 px-3 py-1 mr-2 text-zinc-400">
              <span aria-hidden className="text-lg leading-none">⋯</span>
              <span className="text-[11px]">More tools</span>
            </button>
          </div>
        </nav>
      </div>
    )
  }

  return (
    <aside aria-label="Editing tools" className="touch-targets w-80 flex-shrink min-h-0 flex flex-col gap-4">
      <h2 className="sr-only">Editing tools</h2>
      {tabs}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-zinc-900/60 rounded-xl">{panel}</div>
      <button onClick={onMoreTools} className="shrink-0 py-2.5 text-sm rounded-xl border border-zinc-700 text-zinc-300 hover:text-white hover:border-zinc-500 transition-colors">
        More tools
      </button>
    </aside>
  )
}
