import { useState, useRef, useMemo, type RefObject, type ChangeEvent } from 'react'
import { tabListProps, tabProps } from '../utils/tabs'
import { removeBackground } from '../utils/backgroundRemoval'
import {
  SOLID_COLORS, GRADIENT_PRESETS, SCENE_PRESETS,
  replaceBackgroundSolid, replaceBackgroundGradient, replaceBackgroundScene, replaceBackgroundBlur,
  type GradientConfig,
} from '../utils/backgroundReplace'
import { detectSubjects, computeSmartCrop } from '../utils/smartCrop'
import { usePortraitCrop } from '../hooks/usePortraitCrop'
import { drawPhoto, loadPhoto } from '../utils/photoCanvas'
import { applyStyleTransfer, STYLE_PRESETS } from '../utils/styleTransfer'
import { suggestFilters } from '../utils/filterSuggestions'
import { getStyleImages } from '../utils/styleImages'
import { upscaleImage } from '../utils/upscale'
import { denoisePhoto } from '../utils/denoise'
import { aiJobs, findSubject, useAiJobs, type AiJobKind } from '../state/aiJobs'
import { bakeRetouch, bakeRetouchIntoCutout } from '../render/bakeRetouch'
import { usePhotoWork } from '../state/photoWork'
import { JobStatus } from './JobStatus'
import type { EditState, RetouchOp } from '../types'

interface FilterSuggestion {
  filter: string
  reason: string
  confidence: number
  preset: string
}

interface AIToolsPanelProps {
  imageSrc: string | null
  retouch: EditState['retouch']
  onImageReplace: (dataUrl: string, baked: readonly RetouchOp[]) => boolean
  canvasRef?: RefObject<HTMLCanvasElement | null>
  onApplyChange?: (updater: ((prev: EditState) => EditState) | Partial<EditState>) => void
}

export function AIToolsPanel({ imageSrc, retouch = [], onImageReplace, canvasRef, onApplyChange }: AIToolsPanelProps): React.JSX.Element {
  const { running, cutout } = useAiJobs()
  const { handlePortraitCrop } = usePortraitCrop(imageSrc, onApplyChange!)
  /** One at a time: each of these replaces the photo, and a removal would still paint over the new one */
  const busy = usePhotoWork() !== null
  const isRunning = (kind: AiJobKind): boolean => running?.kind === kind

  const [styleStrength, setStyleStrength] = useState<number>(0.8)
  const [denoiseStrength, setDenoiseStrength] = useState<number>(0.5)

  const [suggestions, setSuggestions] = useState<FilterSuggestion[] | null>(null)
  const [suggestLoading, setSuggestLoading] = useState<boolean>(false)

  const [bgReplaceTab, setBgReplaceTab] = useState<'solid' | 'gradient' | 'scene' | 'blur'>('solid')
  const [blurAmount, setBlurAmount] = useState<number>(20)
  const [customColor, setCustomColor] = useState<string>('#3b82f6')

  const styleFileRef = useRef<HTMLInputElement>(null)
  const styleImages = useMemo(() => getStyleImages(), [])

  /** These tools get the retouched photo, so `retouch` is part of their result */
  const replacePhoto = (result: string): void => {
    if (!onImageReplace(result, retouch)) {
      throw new Error('You undid some retouching while this was running, so the result was not used. Please run it again.')
    }
  }

  const handleRemoveBackground = (): void => {
    if (!imageSrc) return
    void aiJobs.run(
      'background',
      async ({ report }) => {
        report('Loading...', 0)
        const original = await bakeRetouch(imageSrc, retouch)
        return { original, subject: await removeBackground(original, ({ key, percent }) => report(key, percent)) }
      },
      ({ original, subject }) => {
        replacePhoto(subject)
        aiJobs.setCutout({ original, uses: [{ photo: imageSrc, baked: retouch, subject }, { photo: subject, baked: [], subject }] })
      },
    )
  }

  const current = findSubject(cutout, imageSrc, retouch)

  const applyBgReplace = (type: 'solid' | 'gradient' | 'scene' | 'blur', value: string | GradientConfig | { id: string; name: string; colors: string[]; angle: number }): void => {
    if (!cutout || !current) return
    void aiJobs.run(
      'replace-background',
      async ({ report }) => {
        report('Applying...')
        const subject = await bakeRetouchIntoCutout(current.subject, current.missing)
        const canvas = drawPhoto(await loadPhoto(subject))
        const photo = type === 'solid' ? replaceBackgroundSolid(canvas, value as string)
          : type === 'gradient' ? replaceBackgroundGradient(canvas, value as GradientConfig)
            : type === 'scene' ? replaceBackgroundScene(canvas, value as { id: string; name: string; colors: string[]; angle: number })
              : await replaceBackgroundBlur(canvas, cutout.original, blurAmount)
        return { photo, subject }
      },
      ({ photo, subject }) => {
        replacePhoto(photo)
        aiJobs.setCutout({ ...cutout, uses: [...cutout.uses, { photo, baked: [], subject }] })
      },
    )
  }

  const applyCrop = (crop: EditState['customCrop']): void => {
    if (crop) onApplyChange?.((s) => ({ ...s, customCrop: crop, cropRatio: 'custom' }))
  }

  const handleSmartCrop = (): void => {
    if (!imageSrc) return
    void aiJobs.run(
      'smart-crop',
      async () => {
        const img = await loadPhoto(imageSrc)
        const { predictions, facesOnly } = await detectSubjects(img, imageSrc)
        if (predictions.length === 0) throw new Error('No subjects found, so the crop was not changed')
        return { crop: computeSmartCrop(predictions, img.naturalWidth, img.naturalHeight), count: predictions.length, facesOnly }
      },
      ({ crop, count, facesOnly }) => {
        applyCrop(crop)
        const found = `${count} ${facesOnly ? 'face' : 'subject'}${count !== 1 ? 's' : ''} detected — crop applied`
        return facesOnly ? `${found}. The object finder could not be downloaded, so only faces were used.` : found
      },
    )
  }

  const handleStyleTransfer = (style: string | File): void => {
    if (!imageSrc) return
    void aiJobs.run(
      'style',
      async ({ report }) => {
        report('Starting...')
        const url = typeof style === 'string' ? style : URL.createObjectURL(style)
        try {
          return await applyStyleTransfer(await bakeRetouch(imageSrc, retouch), url, styleStrength, report)
        } finally {
          if (typeof style !== 'string') URL.revokeObjectURL(url)
        }
      },
      replacePhoto,
    )
  }

  const handleCustomStyleUpload = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) handleStyleTransfer(file)
  }

  const handleUpscale = (): void => {
    if (imageSrc) void aiJobs.run('upscale', async (job) => upscaleImage(await bakeRetouch(imageSrc, retouch), job), ({ src, width, height }) => {
      replacePhoto(src)
      return `Done. Your photo is now ${width}×${height}.`
    })
  }

  const handleDenoise = (): void => {
    if (imageSrc) void aiJobs.run('denoise', async (job) => denoisePhoto(await bakeRetouch(imageSrc, retouch), denoiseStrength, job), replacePhoto)
  }

  const handleSuggestFilters = (): void => {
    if (!canvasRef?.current) return
    setSuggestLoading(true)
    setTimeout(() => {
      try {
        const results = suggestFilters(canvasRef.current!)
        setSuggestions(results)
      } catch {
        setSuggestions(null)
      } finally {
        setSuggestLoading(false)
      }
    }, 50)
  }

  return (
    <div className="space-y-4">
      {/* Background Removal */}
      <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
        <h3 data-tour="ai" className="text-sm font-semibold text-zinc-300 mb-2">AI Tools</h3>
        <p className="text-[10px] text-zinc-500 mb-3">
          AI features run entirely in your browser. First use downloads models (~10-50 MB).
        </p>

        <div className="space-y-3">
          <button
            onClick={handleRemoveBackground}
            disabled={busy || !imageSrc}
            className="w-full py-2.5 text-sm bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 border border-purple-500/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRunning('background') ? 'Processing...' : 'Remove Background'}
          </button>

          <JobStatus kind="background" />
        </div>
      </div>

      {/* Background Replacement */}
      {current && (
        <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
          <h3 className="text-sm font-semibold text-zinc-300 mb-2">Replace Background</h3>
          <p className="text-[10px] text-zinc-500 mb-3">Choose a new background for your image.</p>

          <div {...tabListProps('Kind of background')} className="flex gap-1 mb-3">
            {([
              { id: 'solid' as const, label: 'Solid' },
              { id: 'gradient' as const, label: 'Gradient' },
              { id: 'scene' as const, label: 'Scene' },
              { id: 'blur' as const, label: 'Blur' },
            ]).map((tab) => (
              <button
                key={tab.id}
                {...tabProps(bgReplaceTab === tab.id)}
                onClick={() => setBgReplaceTab(tab.id)}
                className={`flex-1 py-1.5 text-xs rounded-lg font-medium transition-colors ${
                  bgReplaceTab === tab.id ? 'bg-purple-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <JobStatus kind="replace-background" />

          {bgReplaceTab === 'solid' && (
            <div className="space-y-2">
              <div className="grid grid-cols-8 gap-1.5">
                {SOLID_COLORS.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => applyBgReplace('solid', c.color)}
                    disabled={busy}
                    title={c.name}
                    aria-label={c.name}
                    className="w-full aspect-square rounded-lg border-2 border-zinc-700 hover:border-purple-500 transition-colors disabled:opacity-50"
                    style={{ backgroundColor: c.color }}
                  />
                ))}
              </div>
              <div className="flex gap-2 items-center">
                <input
                  type="color"
                  aria-label="Custom background color"
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value)}
                  className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                />
                <button
                  onClick={() => applyBgReplace('solid', customColor)}
                  disabled={busy}
                  className="flex-1 py-1.5 text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors disabled:opacity-50"
                >
                  Apply Custom Color
                </button>
              </div>
            </div>
          )}

          {bgReplaceTab === 'gradient' && (
            <div className="grid grid-cols-4 gap-2">
              {GRADIENT_PRESETS.map((g) => {
                const angle = g.config.angle
                const bgStyle = `linear-gradient(${angle}deg, ${g.config.color1}, ${g.config.color2})`
                return (
                  <button
                    key={g.id}
                    onClick={() => applyBgReplace('gradient', g.config)}
                    disabled={busy}
                    title={g.name}
                    className="flex flex-col items-center gap-1 group disabled:opacity-50"
                  >
                    <div
                      className="w-full aspect-square rounded-lg border-2 border-zinc-700 group-hover:border-purple-500 transition-colors"
                      style={{ background: bgStyle }}
                    />
                    <span className="text-[9px] text-zinc-500 group-hover:text-zinc-300">{g.name}</span>
                  </button>
                )
              })}
            </div>
          )}

          {bgReplaceTab === 'scene' && (
            <div className="grid grid-cols-4 gap-2">
              {SCENE_PRESETS.map((s) => {
                const stops = s.colors.map((c, i) => `${c} ${(i / Math.max(1, s.colors.length - 1)) * 100}%`).join(', ')
                const bgStyle = `linear-gradient(${s.angle}deg, ${stops})`
                return (
                  <button
                    key={s.id}
                    onClick={() => applyBgReplace('scene', s)}
                    disabled={busy}
                    title={s.name}
                    className="flex flex-col items-center gap-1 group disabled:opacity-50"
                  >
                    <div
                      className="w-full aspect-square rounded-lg border-2 border-zinc-700 group-hover:border-purple-500 transition-colors"
                      style={{ background: bgStyle }}
                    />
                    <span className="text-[9px] text-zinc-500 group-hover:text-zinc-300">{s.name}</span>
                  </button>
                )
              })}
            </div>
          )}

          {bgReplaceTab === 'blur' && (
            <div className="space-y-3">
              <p className="text-[10px] text-zinc-500">Blur the original background behind the subject.</p>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-zinc-400">Blur Amount</span>
                  <span className="text-zinc-300">{blurAmount}px</span>
                </div>
                <input
                  type="range"
                  aria-label="Blur amount"
                  aria-valuetext={`${blurAmount}px`}
                  min={5}
                  max={50}
                  step={1}
                  value={blurAmount}
                  onChange={(e) => setBlurAmount(parseInt(e.target.value))}
                  className="w-full h-2 bg-zinc-700 rounded-lg appearance-none accent-purple-500 cursor-pointer"
                />
              </div>
              <button
                onClick={() => applyBgReplace('blur', '')}
                disabled={busy}
                className="w-full py-2 text-sm bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 border border-purple-500/30 rounded-lg transition-colors disabled:opacity-50"
              >
                {isRunning('replace-background') ? 'Applying...' : 'Apply Blurred Background'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Smart Auto-Crop */}
      <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
        <h3 className="text-sm font-semibold text-zinc-300 mb-2">Smart Crop</h3>
        <p className="text-[10px] text-zinc-500 mb-3">
          Uses object detection to find subjects and crop around them.
        </p>

        <div className="space-y-3">
          <button
            onClick={handleSmartCrop}
            disabled={busy || !imageSrc}
            className="w-full py-2.5 text-sm bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRunning('smart-crop') ? 'Detecting subjects...' : 'Smart Crop'}
          </button>

          <JobStatus kind="smart-crop" />

          <button
            onClick={handlePortraitCrop}
            disabled={busy || !imageSrc}
            className="w-full py-2.5 text-sm bg-rose-500/20 hover:bg-rose-500/30 text-rose-400 border border-rose-500/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isRunning('portrait-crop') ? 'Detecting faces...' : 'Portrait Crop'}
          </button>

          <JobStatus kind="portrait-crop" />
        </div>
      </div>

      {/* Style Transfer */}
      <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
        <h3 className="text-sm font-semibold text-zinc-300 mb-2">Style Transfer</h3>
        <p className="text-[10px] text-zinc-500 mb-3">
          Apply the visual style of famous paintings to your photo. First use downloads ~12 MB of models.
        </p>

        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Strength</span>
              <span className="text-zinc-300">{Math.round(styleStrength * 100)}%</span>
            </div>
            <input
              type="range"
              aria-label="Style strength"
              aria-valuetext={`${Math.round(styleStrength * 100)}%`}
              min={0.1}
              max={1}
              step={0.05}
              value={styleStrength}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setStyleStrength(Number(e.target.value))}
              className="w-full accent-indigo-500"
              disabled={busy}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {STYLE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => handleStyleTransfer(styleImages[preset.id])}
                disabled={busy || !imageSrc}
                className="group relative overflow-hidden rounded-lg border border-zinc-700 hover:border-indigo-500/50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <img
                  src={styleImages[preset.id]}
                  alt=""
                  className="w-full h-12 object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1.5 py-1 text-[10px] text-zinc-200 font-medium">
                  {preset.name}
                </span>
              </button>
            ))}
          </div>

          <div>
            <input
              ref={styleFileRef}
              type="file"
              accept="image/*"
              onChange={handleCustomStyleUpload}
              className="hidden"
              aria-label="Choose a picture to take the style from"
            />
            <button
              onClick={() => styleFileRef.current?.click()}
              disabled={busy || !imageSrc}
              className="w-full py-2 text-sm bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Upload Custom Style
            </button>
          </div>

          <JobStatus kind="style" />
        </div>
      </div>

      {/* Upscale */}
      <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
        <h3 className="text-sm font-semibold text-zinc-300 mb-2">Upscale (2x)</h3>
        <p className="text-[10px] text-zinc-500 mb-3">
          Double your image resolution using AI. First use downloads a model (~5 MB).
        </p>
        <button
          onClick={handleUpscale}
          disabled={busy || !imageSrc}
          className="w-full py-2.5 text-sm bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 border border-blue-500/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isRunning('upscale') ? 'Upscaling...' : 'Upscale 2x'}
        </button>
        <JobStatus kind="upscale" canCancel />
      </div>

      {/* Denoise */}
      <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
        <h3 className="text-sm font-semibold text-zinc-300 mb-2">Denoise</h3>
        <p className="text-[10px] text-zinc-500 mb-3">
          Reduce noise from low-light or high-ISO photos.
        </p>
        <div className="mb-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-zinc-400">Strength</span>
            <span className="text-zinc-300">{Math.round(denoiseStrength * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label="Denoise strength"
            aria-valuetext={`${Math.round(denoiseStrength * 100)}%`}
            min={0.1}
            max={1}
            step={0.05}
            value={denoiseStrength}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setDenoiseStrength(Number(e.target.value))}
            className="w-full accent-cyan-500"
            disabled={busy}
          />
        </div>
        <button
          onClick={handleDenoise}
          disabled={busy || !imageSrc}
          className="w-full py-2.5 text-sm bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-400 border border-cyan-500/30 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isRunning('denoise') ? 'Processing...' : 'Reduce Noise'}
        </button>
        <JobStatus kind="denoise" canCancel />
      </div>

      {/* Filter Suggestions */}
      <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
        <h4 className="text-xs text-zinc-400 font-medium mb-2">Filter Suggestions</h4>
        <button
          onClick={handleSuggestFilters}
          disabled={suggestLoading}
          className="w-full py-2 text-sm bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 border border-emerald-500/30 rounded-lg transition-colors disabled:opacity-50"
        >
          {suggestLoading ? 'Analyzing...' : 'Analyze Image'}
        </button>
        {suggestions && (
          <div className="mt-2 space-y-1">
            {suggestions.map((s, i) => (
              <button
                key={i}
                onClick={() => onApplyChange?.((state) => ({ ...state, preset: s.preset }))}
                className="w-full flex items-center gap-2 px-3 py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition-colors text-left"
              >
                <span className="text-xs text-zinc-200 font-medium capitalize">{s.filter}</span>
                <span className="text-xs text-zinc-500 flex-1">{s.reason}</span>
                <span className="text-xs text-emerald-400">{Math.round(s.confidence * 100)}%</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
