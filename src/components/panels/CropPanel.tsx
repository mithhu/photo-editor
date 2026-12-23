import { useId, type ChangeEvent, type ReactNode } from 'react'
import { CROP_RATIOS } from '../../utils/cropUtils'
import { CROP_RATIO_LABELS } from './config'
import { OptionButton } from './OptionButton'
import { actionClass, ERROR_BOX } from './panelUtils'
import type { PanelProps } from './types'
import type { PanelState } from './usePanelState'

const FULL_CROP = { x: 0, y: 0, w: 1, h: 1 }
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

  return (
    <>
      <div role="group" aria-label="Crop shape" className={compact ? 'flex gap-2 overflow-x-auto pb-2 scrollbar-none' : 'flex flex-wrap gap-2'}>
        {CROP_RATIOS.map((r) => (
          <OptionButton
            key={r}
            active={cropRatio === r}
            compact={compact}
            className="py-2 px-3 text-xs rounded-lg"
            onClick={() => applyChange({ cropRatio: r, customCrop: r === 'custom' ? FULL_CROP : null })}
          >
            {CROP_RATIO_LABELS[r] ?? r}
          </OptionButton>
        ))}
        <button
          onClick={portraitCrop.handlePortraitCrop}
          disabled={portraitCrop.loading || !hasImage}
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
              <input
                id={`${id}-${k}`}
                type="number"
                aria-label={CROP_FIELD_NAMES[k]}
                min={0}
                max={100}
                value={Math.round((customCrop ?? FULL_CROP)[k] * 100)}
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  const v = Number(e.target.value) / 100
                  applyNestedSliderChange((s) => ({
                    ...s,
                    customCrop: { ...(s.customCrop ?? FULL_CROP), [k]: Math.max(0, Math.min(1, v)) },
                  }))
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
          onClick={() => applyChange({ cropRatio: 'original', customCrop: null })}
          className={`w-full ${compact ? 'mt-2' : 'mt-4'} ${actionClass(compact)}`}
        >
          Reset Crop
        </button>
      )}
      {!compact && cropRatio !== 'original' && (
        <p className="mt-3 text-xs text-zinc-500">
          Drag the crop handles on the image to adjust. The crop is applied live to the canvas and will be included when you download or share.
        </p>
      )}
    </>
  )
}
