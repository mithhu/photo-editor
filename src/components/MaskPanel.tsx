import { useEffect } from 'react'
import { maskKey, setActiveMask } from '../state/maskGuide'
import { Slider } from './Slider'

export interface Mask {
  id: number
  type: 'radial' | 'linear'
  centerX: number
  centerY: number
  radiusX: number
  radiusY: number
  feather: number
  startX: number
  startY: number
  endX: number
  endY: number
  brightness: number
  contrast: number
  saturation: number
  invert: boolean
}

const MAX_MASKS = 3

function createRadialMask(): Mask {
  return {
    id: Date.now(),
    type: 'radial',
    centerX: 0.5,
    centerY: 0.5,
    radiusX: 0.3,
    radiusY: 0.3,
    feather: 0.5,
    startX: 0,
    startY: 0.5,
    endX: 1,
    endY: 0.5,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    invert: false,
  }
}

function createLinearMask(): Mask {
  return {
    id: Date.now(),
    type: 'linear',
    centerX: 0.5,
    centerY: 0.5,
    radiusX: 0.3,
    radiusY: 0.3,
    feather: 0.5,
    startX: 0,
    startY: 0.5,
    endX: 1,
    endY: 0.5,
    brightness: 0,
    contrast: 0,
    saturation: 0,
    invert: false,
  }
}

interface MaskPanelProps {
  masks?: Mask[]
  onMasksChange: (masks: Mask[]) => void
}

export function MaskPanel({ masks = [], onMasksChange }: MaskPanelProps) {
  // The outline is shown while someone is busy with a mask, here or on the photo
  useEffect(() => {
    const handleAttention = (e: Event): void => {
      const mask = e.target instanceof Element ? e.target.closest('[data-mask-key]') : null
      setActiveMask(mask?.getAttribute('data-mask-key') ?? null)
    }
    document.addEventListener('pointerdown', handleAttention, true)
    document.addEventListener('focusin', handleAttention)
    return () => {
      document.removeEventListener('pointerdown', handleAttention, true)
      document.removeEventListener('focusin', handleAttention)
      setActiveMask(null)
    }
  }, [])

  const add = (mask: Mask): void => {
    if (masks.length >= MAX_MASKS) return
    onMasksChange([...masks, mask])
    setActiveMask(maskKey(mask, masks.length))
  }

  const updateMask = (index: number, updates: Partial<Mask>): void => {
    const next = [...(masks || [])]
    next[index] = { ...next[index], ...updates }
    onMasksChange(next)
  }

  const deleteMask = (index: number): void => {
    onMasksChange((masks || []).filter((_, i) => i !== index))
  }

  return (
    <div className="mt-4 lg:mt-6 bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
      <h3 className="text-sm font-semibold text-zinc-300 mb-4">Local Adjustments</h3>
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => add(createRadialMask())}
          disabled={masks.length >= MAX_MASKS}
          className="flex-1 py-2 text-sm bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-300 rounded-lg transition-colors"
        >
          Add Radial Mask
        </button>
        <button
          onClick={() => add(createLinearMask())}
          disabled={masks.length >= MAX_MASKS}
          className="flex-1 py-2 text-sm bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 disabled:cursor-not-allowed text-zinc-300 rounded-lg transition-colors"
        >
          Add Linear Mask
        </button>
      </div>
      {masks.length >= MAX_MASKS && (
        <p className="text-xs text-zinc-500 mb-3">Max {MAX_MASKS} masks for performance.</p>
      )}
      {masks.length > 0 && (
        <p className="text-xs text-zinc-500 mb-3">Drag the dot on the photo to move a mask.</p>
      )}
      <div className="space-y-4">
        {(masks || []).map((mask, index) => (
          <div
            key={mask.id ?? index}
            role="group"
            data-mask-key={maskKey(mask, index)}
            aria-label={`${mask.type} mask ${index + 1}`}
            className="p-3 rounded-lg bg-zinc-800/80 border border-zinc-700 space-y-3"
          >
            <div className="flex justify-between items-center">
              <span className="text-xs font-medium text-indigo-400 capitalize">
                {mask.type === 'radial' ? 'Radial' : 'Linear'} Mask {index + 1}
              </span>
              <button
                onClick={() => deleteMask(index)}
                aria-label={`Delete mask ${index + 1}`}
                className="text-red-400 hover:text-red-300 text-sm"
              >
                Delete
              </button>
            </div>
            {mask.type === 'radial' ? (
              <>
                <Slider
                  label="Center X"
                  value={mask.centerX ?? 0.5}
                  onChange={(v) => updateMask(index, { centerX: v })}
                  min={0}
                  max={1}
                  defaultValue={0.5}
                />
                <Slider
                  label="Center Y"
                  value={mask.centerY ?? 0.5}
                  onChange={(v) => updateMask(index, { centerY: v })}
                  min={0}
                  max={1}
                  defaultValue={0.5}
                />
                <Slider
                  label="Radius X"
                  value={mask.radiusX ?? 0.3}
                  onChange={(v) => updateMask(index, { radiusX: v })}
                  min={0.05}
                  max={1}
                  defaultValue={0.3}
                />
                <Slider
                  label="Radius Y"
                  value={mask.radiusY ?? 0.3}
                  onChange={(v) => updateMask(index, { radiusY: v })}
                  min={0.05}
                  max={1}
                  defaultValue={0.3}
                />
                <Slider
                  label="Feather"
                  value={mask.feather ?? 0.5}
                  onChange={(v) => updateMask(index, { feather: v })}
                  min={0}
                  max={1}
                  defaultValue={0.5}
                />
              </>
            ) : (
              <>
                <Slider
                  label="Start X"
                  value={mask.startX ?? 0}
                  onChange={(v) => updateMask(index, { startX: v })}
                  min={0}
                  max={1}
                  defaultValue={0}
                />
                <Slider
                  label="Start Y"
                  value={mask.startY ?? 0.5}
                  onChange={(v) => updateMask(index, { startY: v })}
                  min={0}
                  max={1}
                  defaultValue={0.5}
                />
                <Slider
                  label="End X"
                  value={mask.endX ?? 1}
                  onChange={(v) => updateMask(index, { endX: v })}
                  min={0}
                  max={1}
                  defaultValue={1}
                />
                <Slider
                  label="End Y"
                  value={mask.endY ?? 0.5}
                  onChange={(v) => updateMask(index, { endY: v })}
                  min={0}
                  max={1}
                  defaultValue={0.5}
                />
              </>
            )}
            <Slider
              label="Brightness"
              value={mask.brightness ?? 0}
              onChange={(v) => updateMask(index, { brightness: v })}
              min={-1}
              max={1}
              defaultValue={0}
            />
            <Slider
              label="Contrast"
              value={mask.contrast ?? 0}
              onChange={(v) => updateMask(index, { contrast: v })}
              min={-1}
              max={1}
              defaultValue={0}
            />
            <Slider
              label="Saturation"
              value={mask.saturation ?? 0}
              onChange={(v) => updateMask(index, { saturation: v })}
              min={-1}
              max={1}
              defaultValue={0}
            />
            <label className="flex items-center gap-2 text-sm text-zinc-400">
              <input
                type="checkbox"
                checked={!!mask.invert}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => updateMask(index, { invert: e.target.checked })}
                className="rounded accent-indigo-500"
              />
              Invert mask
            </label>
          </div>
        ))}
      </div>
    </div>
  )
}
