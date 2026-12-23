import { useId, useRef, type ReactNode } from 'react'
import { CROP_RATIOS, setCropSide, type CropBox } from '../../utils/cropUtils'
import { NumberField } from '../NumberField'
import { CROP_RATIO_LABELS } from './config'
import { OptionButton } from './OptionButton'
import { actionClass, ERROR_BOX } from './panelUtils'
import type { PanelProps } from './types'
import type { PanelState } from './usePanelState'

const FULL_CROP = { x: 0, y: 0, w: 1, h: 1 }
/** Shows the crop frame, with all of it in view */
const CROP_VIEW = { drawingMode: 'crop', zoom: 1, panX: 0, panY: 0 } as const
const CROP_FIELD_NAMES = { x: 'X, left edge in percent', y: 'Y, top edge in percent', w: 'W, width in percent', h: 'H, height in percent' }

interface CropPanelProps extends PanelProps {
  portraitCrop: PanelState['portraitCrop']
  hasImage: boolean
  /** Extra controls between the ratios and the reset button */
  children?: ReactNode
}

export function CropPanel({ editState, applyChange, applyNestedSliderChange, portraitCrop, hasImage, compact, children }: CropPanelProps) {
  const { cropRatio, customCrop } = editState
  const id = useId()
  const cropping = editState.drawingMode === 'crop'
  // Typing 80 passes 8 and could pass 88: each must not leave the other sides smaller for good
  const cropBeforeTyping = useRef<CropBox>(FULL_CROP)

  const chooseRatio = (ratio: string): void => applyChange((s) => ({
    ...s,
    cropRatio: ratio,
    // Going free-form keeps a frame that was already placed
    customCrop: ratio === 'custom' ? s.customCrop ?? FULL_CROP : null,
    ...(ratio === 'original' ? { drawingMode: null } : CROP_VIEW),
  }))

  return (
    <>
      <div role="group" aria-label="Crop shape" className={compact ? 'flex gap-2 overflow-x-auto pb-2 scrollbar-none' : 'flex flex-wrap gap-2'}>
        {CROP_RATIOS.map((r) => (
          <OptionButton
            key={r}
            active={cropRatio === r}
            compact={compact}
            className="py-2 px-3 text-xs rounded-lg"
            onClick={() => chooseRatio(r)}
          >
            {CROP_RATIO_LABELS[r] ?? r}
          </OptionButton>
        ))}
        <button
          onClick={portraitCrop.handlePortraitCrop}
          disabled={portraitCrop.busy || !hasImage}
          className={`px-3 text-xs transition-colors bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 disabled:opacity-50 disabled:cursor-not-allowed ${
            compact ? 'shrink-0 py-1.5 rounded-full' : 'py-2 rounded-lg'
          }`}
        >
          {portraitCrop.loading ? 'Detecting...' : 'Portrait'}
        </button>
      </div>
      {portraitCrop.error && <div role="alert" className={ERROR_BOX}>{portraitCrop.error}</div>}
      {!compact && cropRatio === 'custom' && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {(['x', 'y', 'w', 'h'] as const).map((k) => (
            <div key={k}>
              <label htmlFor={`${id}-${k}`} className="text-xs text-zinc-500">{k.toUpperCase()}</label>
              <NumberField
                id={`${id}-${k}`}
                aria-label={CROP_FIELD_NAMES[k]}
                min={k === 'x' || k === 'y' ? 0 : 1}
                max={100}
                value={Math.round((customCrop ?? FULL_CROP)[k] * 100)}
                onFocus={() => { cropBeforeTyping.current = customCrop ?? FULL_CROP }}
                onChange={(value) => {
                  const crop = setCropSide(cropBeforeTyping.current, k, value / 100)
                  applyNestedSliderChange((s) => ({ ...s, customCrop: crop }))
                }}
                className="w-full bg-zinc-800 px-2 py-1 rounded text-sm text-zinc-200"
              />
            </div>
          ))}
        </div>
      )}
      {children}
      {cropRatio !== 'original' && (
        <button
          onClick={() => applyChange(cropping ? { drawingMode: null } : CROP_VIEW)}
          className={`w-full rounded-lg py-2 bg-indigo-500 hover:bg-indigo-400 text-zinc-900 font-medium transition-colors ${compact ? 'mt-2 text-xs' : 'mt-4 text-sm'}`}
        >
          {cropping ? 'Done cropping' : 'Adjust Crop'}
        </button>
      )}
      {cropRatio !== 'original' && (
        <button
          onClick={() => chooseRatio('original')}
          className={`w-full mt-2 ${actionClass(compact)}`}
        >
          Reset Crop
        </button>
      )}
      {!compact && cropRatio !== 'original' && (
        <p className="mt-3 text-xs text-zinc-500">
          {cropping ? 'Drag the frame on the photo, then choose Done.' : 'The photo is cropped in the preview and in what you download or share.'}
        </p>
      )}
    </>
  )
}
