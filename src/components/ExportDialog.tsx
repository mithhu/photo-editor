import React, { useState, useEffect, useMemo } from 'react'
import type { OutputSize, Size } from '../render/layout'
import { getRenderLimits } from '../render/limits'
import type { RenderOptions, RenderResult } from '../render/renderImage'
import { computeExportPlacement, type FitMode, describeCutOff } from '../utils/exportGeometry'
import { encodeExport, type ExportSettings } from '../utils/exportImage'
import { downloadBlob } from '../utils/shareUtils'
import { announce } from '../utils/announce'
import { useFinishedPhoto } from '../hooks/useFinishedPhoto'
import { Dialog, DialogHeader } from './Dialog'
import { WaitNotice } from './WaitNotice'
import { ExportPreview } from './ExportPreview'
import { NumberField } from './NumberField'

interface ExportPreset {
  id: string
  label: string
  w: number | null
  h: number | null
}

interface FormatOption {
  id: string
  label: string
  mimeType: string
  ext: string
  hasQuality: boolean
}

const EXPORT_PRESETS: ExportPreset[] = [
  { id: 'original', label: 'Original', w: null, h: null },
  { id: 'ig-square', label: 'IG Square', w: 1080, h: 1080 },
  { id: 'ig-story', label: 'IG Story', w: 1080, h: 1920 },
  { id: 'ig-post', label: 'IG Post', w: 1080, h: 1350 },
  { id: 'fb-cover', label: 'FB Cover', w: 820, h: 312 },
  { id: 'yt-thumb', label: 'YT Thumb', w: 1280, h: 720 },
  { id: 'twitter', label: 'Twitter', w: 1200, h: 675 },
]

const FORMATS: FormatOption[] = [
  { id: 'png', label: 'PNG', mimeType: 'image/png', ext: 'png', hasQuality: false },
  { id: 'jpeg', label: 'JPEG', mimeType: 'image/jpeg', ext: 'jpg', hasQuality: true },
  { id: 'webp', label: 'WEBP', mimeType: 'image/webp', ext: 'webp', hasQuality: true },
]

const FIT_OPTIONS: { id: FitMode; label: string }[] = [
  { id: 'fill', label: 'Fill (crop edges)' },
  { id: 'fit', label: 'Fit (add borders)' },
]

const DEFAULT_QUALITY = 92
const ESTIMATE_DELAY_MS = 300

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatDimensions({ w, h }: Size): string {
  return `${w} × ${h}`
}

/** A finished file, or why it could not be made, for one set of choices */
interface EncodedExport {
  photo: RenderResult
  settings: ExportSettings
  blob: Blob | null
  error: string | null
}

function errorMessage(err: unknown): string {
  return err instanceof Error && err.name === 'Error' ? err.message : 'The file could not be created. Try a smaller size.'
}

interface ExportDialogProps {
  renderFull: (options?: RenderOptions) => Promise<RenderResult>
  /** Changes whenever the photo or its edits do */
  photoVersion: object
  getOutputSize: () => OutputSize | null
  onClose: () => void
}

export function ExportDialog({ renderFull, photoVersion, getOutputSize, onClose }: ExportDialogProps) {
  // One render serves every choice, until work that was still running changes the photo.
  const { value: rendered, error: renderError, retry, retrySmaller, waitingFor, stopWaiting } = useFinishedPhoto(renderFull, photoVersion)
  const [expectedSize] = useState<OutputSize | null>(getOutputSize)
  const [limits] = useState(getRenderLimits)
  const [format, setFormat] = useState<string>('png')
  const [quality, setQuality] = useState<number>(DEFAULT_QUALITY)
  const [encoded, setEncoded] = useState<EncodedExport | null>(null)
  const [saving, setSaving] = useState<boolean>(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [selectedPreset, setSelectedPreset] = useState<string | null>('original')
  const [resize, setResize] = useState<boolean>(false)
  const [customSize, setCustomSize] = useState<Size | null>(null)
  const [fitMode, setFitMode] = useState<FitMode>('fill')
  const [lockRatio, setLockRatio] = useState<boolean>(true)
  const [showSharePrompt, setShowSharePrompt] = useState<boolean>(false)
  const [watermark, setWatermark] = useState<boolean>(true)
  const [watermarkText, setWatermarkText] = useState<string>('photosai.vercel.app')
  const [watermarkPosition, setWatermarkPosition] = useState<string>('bottom-right')
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.25)

  const currentFormat = FORMATS.find((f) => f.id === format) ?? FORMATS[0]
  const { mimeType, ext, hasQuality } = currentFormat

  const photoW = rendered?.canvas.width ?? expectedSize?.width ?? 0
  const photoH = rendered?.canvas.height ?? expectedSize?.height ?? 0
  const photoSize: Size = { w: photoW, h: photoH }
  const limited = rendered?.limited ?? expectedSize?.limited ?? false
  const exportW = resize && customSize ? customSize.w : photoW
  const exportH = resize && customSize ? customSize.h : photoH
  const exportSize: Size = { w: exportW, h: exportH }
  const hasSize = photoW > 0 && photoH > 0
  const placement = hasSize ? computeExportPlacement(photoSize, exportSize, fitMode) : null
  const cutOff = placement && describeCutOff(placement, photoSize)
  const tooLarge = Math.max(exportW, exportH) > limits.maxDimension || exportW * exportH > limits.maxPixels

  const settings = useMemo<ExportSettings>(() => ({
    size: { w: exportW, h: exportH },
    fitMode,
    mimeType,
    quality: hasQuality ? quality / 100 : undefined,
    watermark: watermark ? { text: watermarkText, position: watermarkPosition, opacity: watermarkOpacity } : null,
  }), [exportW, exportH, fitMode, mimeType, hasQuality, quality, watermark, watermarkText, watermarkPosition, watermarkOpacity])
  const currentFile = encoded?.settings === settings && encoded.photo === rendered ? encoded : null
  const canDownload = !!rendered && !tooLarge && !saving

  // Encoding the real file is the only honest size estimate, and Download can then reuse it.
  useEffect(() => {
    if (!rendered || tooLarge) return
    let current = true
    const timer = setTimeout(() => {
      encodeExport(rendered.canvas, settings)
        .then((blob) => { if (current) setEncoded({ photo: rendered, settings, blob, error: null }) })
        .catch((err: unknown) => { if (current) setEncoded({ photo: rendered, settings, blob: null, error: errorMessage(err) }) })
    }, ESTIMATE_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [rendered, settings, tooLarge])

  const handlePresetSelect = (preset: ExportPreset): void => {
    setSelectedPreset(preset.id)
    if (preset.w === null || preset.h === null) {
      setResize(false)
      setCustomSize(null)
    } else {
      setResize(true)
      setCustomSize({ w: preset.w, h: preset.h })
      setLockRatio(false)
    }
  }

  const handleResizeToggle = (checked: boolean): void => {
    setResize(checked)
    if (!checked) {
      setSelectedPreset('original')
      setCustomSize(null)
    }
  }

  const handleWidthChange = (w: number): void => {
    setSelectedPreset(null)
    setCustomSize({ w, h: lockRatio ? Math.max(1, Math.round((w * photoH) / photoW)) : exportH })
  }

  const handleHeightChange = (h: number): void => {
    setSelectedPreset(null)
    setCustomSize({ w: lockRatio ? Math.max(1, Math.round((h * photoW) / photoH)) : exportW, h })
  }

  const handleDownload = async (): Promise<void> => {
    if (!rendered || !canDownload) return
    setSaving(true)
    setSaveError(null)
    try {
      const blob = currentFile?.blob ?? await encodeExport(rendered.canvas, settings)
      downloadBlob(blob, `photosai-${Date.now()}.${ext}`)
      setShowSharePrompt(true)
      announce('Photo saved')
    } catch (err: unknown) {
      setSaveError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const suggestedCaption = 'Edited with PhotosAI - free AI photo editor'
  const suggestedHashtags = '#PhotosAI #PhotoEditing #AIPhoto #FreePhotoEditor'

  const handleShareTwitter = (): void => {
    const text = encodeURIComponent(`${suggestedCaption} ${suggestedHashtags}`)
    window.open(`https://twitter.com/intent/tweet?text=${text}&url=${encodeURIComponent('https://photosai.vercel.app')}`, '_blank')
  }

  return (
    <Dialog label="Export" onClose={onClose}>
      <DialogHeader title="Export" onClose={onClose} />
      <WaitNotice waitingFor={waitingFor} onSkip={stopWaiting} />

      <ExportPreview photo={rendered?.canvas ?? null} settings={settings} hidden={tooLarge || !hasSize}>
        {cutOff && (
          <p role="status" className="text-xs text-amber-400">
            Cuts off the {cutOff.sides}: {cutOff.percent}% of your photo.{' '}
            <button type="button" onClick={() => setFitMode('fit')} className="underline hover:text-amber-300">Show all of it instead</button>
          </p>
        )}
      </ExportPreview>

      <div className="px-5 pt-4 pb-4 space-y-4">
        <div>
          <span className="text-sm text-zinc-400 block mb-2">Presets</span>
          <div role="group" aria-label="Size presets" className="flex flex-wrap gap-1.5">
            {EXPORT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => handlePresetSelect(preset)}
                aria-pressed={selectedPreset === preset.id}
                className={`py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors ${
                  selectedPreset === preset.id
                    ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/50'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="text-sm text-zinc-400 block mb-2">Format</span>
          <div role="group" aria-label="File format" className="flex gap-2">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                onClick={() => { setFormat(f.id); setSaveError(null) }}
                aria-pressed={format === f.id}
                className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                  format === f.id
                    ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/50'
                    : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={resize}
              disabled={!hasSize}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleResizeToggle(e.target.checked)}
              className="accent-indigo-500 w-4 h-4 rounded"
            />
            <span className="text-sm text-zinc-300">Resize</span>
          </label>
          {resize && (
            <div className="mt-3 flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor="export-width" className="text-xs text-zinc-500 block mb-1">Width</label>
                <NumberField
                  id="export-width"
                  min={1}
                  max={limits.maxDimension}
                  value={exportW}
                  onChange={handleWidthChange}
                  className="w-full bg-zinc-800 border border-zinc-700 px-2 py-1.5 rounded-lg text-sm text-zinc-200 tabular-nums"
                />
              </div>
              <button
                onClick={() => setLockRatio((v) => !v)}
                aria-pressed={lockRatio}
                aria-label="Lock aspect ratio"
                className={`mb-0.5 p-1.5 rounded-lg text-sm transition-colors ${
                  lockRatio ? 'bg-indigo-500/20 text-indigo-400' : 'bg-zinc-800 text-zinc-500'
                }`}
                title={lockRatio ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
              >
                {lockRatio ? '🔗' : '🔓'}
              </button>
              <div className="flex-1">
                <label htmlFor="export-height" className="text-xs text-zinc-500 block mb-1">Height</label>
                <NumberField
                  id="export-height"
                  min={1}
                  max={limits.maxDimension}
                  value={exportH}
                  onChange={handleHeightChange}
                  className="w-full bg-zinc-800 border border-zinc-700 px-2 py-1.5 rounded-lg text-sm text-zinc-200 tabular-nums"
                />
              </div>
            </div>
          )}
          {resize && placement && !placement.sameShape && (
            <div className="mt-3">
              <span className="text-xs text-zinc-500 block mb-2">This size has a different shape from your photo</span>
              <div role="group" aria-label="How to fit your photo" className="flex gap-1.5">
                {FIT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    onClick={() => setFitMode(option.id)}
                    aria-pressed={fitMode === option.id}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                      fitMode === option.id
                        ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/50'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={watermark}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWatermark(e.target.checked)}
              className="accent-indigo-500 w-4 h-4 rounded"
            />
            <span className="text-sm text-zinc-300">Add watermark</span>
          </label>
          {watermark && (
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="export-watermark" className="text-xs text-zinc-500 block mb-1">Text</label>
                <input
                  id="export-watermark"
                  type="text"
                  value={watermarkText}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWatermarkText(e.target.value)}
                  placeholder="PhotosAI"
                  className="w-full bg-zinc-800 border border-zinc-700 px-2 py-1.5 rounded-lg text-sm text-zinc-200"
                />
              </div>
              <div>
                <span className="text-xs text-zinc-500 block mb-2">Position</span>
                <div role="group" aria-label="Watermark position" className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'bottom-right', label: 'Bottom Right' },
                    { id: 'bottom-left', label: 'Bottom Left' },
                    { id: 'center', label: 'Center' },
                  ].map((pos) => (
                    <button
                      key={pos.id}
                      onClick={() => setWatermarkPosition(pos.id)}
                      aria-pressed={watermarkPosition === pos.id}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                        watermarkPosition === pos.id
                          ? 'bg-indigo-500/20 text-indigo-400 border border-indigo-500/50'
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                      }`}
                    >
                      {pos.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-zinc-400">Opacity</span>
                  <span className="text-zinc-300 tabular-nums">
                    {Math.round(watermarkOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Watermark opacity"
                  aria-valuetext={`${Math.round(watermarkOpacity * 100)}%`}
                  min={0.1}
                  max={0.8}
                  step={0.05}
                  value={watermarkOpacity}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setWatermarkOpacity(Number(e.target.value))}
                  className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
              </div>
            </div>
          )}
        </div>

        {hasQuality && (
          <div>
            <div className="flex justify-between text-sm mb-1">
              <span className="text-zinc-400">Quality</span>
              <span className="text-zinc-300 tabular-nums">{quality}%</span>
            </div>
            <input
              type="range"
              aria-label="Quality"
              aria-valuetext={`${quality}%`}
              min={1}
              max={100}
              value={quality}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuality(Number(e.target.value))}
              className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
          </div>
        )}

        <div className="text-sm text-zinc-400 space-y-1">
          {hasSize && (
            <div>
              Dimensions: <span className="text-zinc-200 font-medium tabular-nums">{formatDimensions(exportSize)} px</span>
            </div>
          )}
          {rendered && !tooLarge && (
            <div>
              Estimated size:{' '}
              <span className="text-zinc-200 font-medium">
                {currentFile?.blob ? formatFileSize(currentFile.blob.size) : currentFile ? 'unavailable' : 'calculating…'}
              </span>
            </div>
          )}
        </div>

        {limited && hasSize && (
          <p className="text-xs text-amber-400">
            This device can't handle your photo at full size, so the largest it can export is {formatDimensions(photoSize)} px.
          </p>
        )}
        {!tooLarge && placement?.enlarged && (
          <p className="text-xs text-amber-400">
            This is larger than your photo ({formatDimensions(photoSize)} px), so it will be enlarged and may look soft.
          </p>
        )}
      </div>

      <div className="sticky bottom-0 z-10 px-5 pt-3 pb-5 space-y-3 bg-zinc-900 border-t border-zinc-800">
        {tooLarge && (
          <p role="alert" className="text-xs text-red-400">
            That size is too large for this device. Choose a smaller width or height.
          </p>
        )}
        {(saveError || currentFile?.error) && (
          <p role="alert" className="text-xs text-red-400">{saveError || currentFile?.error}</p>
        )}
        {renderError && (
          <div role="alert" className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
            {renderError}
            <button onClick={retry} className="ml-2 underline hover:text-red-300">Try again</button>
            {retrySmaller && <button onClick={retrySmaller} className="ml-2 underline hover:text-red-300">Make it smaller</button>}
          </div>
        )}
        {showSharePrompt ? (
          <div className="space-y-3">
            <div className="text-center">
              <span className="text-lg" aria-hidden>🎉</span>
              <h3 className="text-sm font-semibold text-zinc-200 mt-1">Photo saved! Share your creation?</h3>
            </div>
            <div className="bg-zinc-800/60 rounded-lg p-3 border border-zinc-700/50">
              <p className="text-xs text-zinc-400 mb-1">Suggested caption:</p>
              <p className="text-xs text-zinc-300">{suggestedCaption}</p>
              <p className="text-xs text-purple-400 mt-1">{suggestedHashtags}</p>
              <button
                onClick={() => { navigator.clipboard?.writeText(`${suggestedCaption}\n\n${suggestedHashtags}\nhttps://photosai.vercel.app`).then(() => announce('Caption copied'), () => undefined) }}
                className="mt-2 text-[10px] text-indigo-400 hover:text-indigo-300"
              >
                Copy caption
              </button>
            </div>
            <div className="flex gap-2">
              <button onClick={handleShareTwitter} className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs transition-colors">
                Share on X
              </button>
              <button onClick={onClose} className="flex-1 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-600 text-white text-xs font-medium transition-colors">
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              onClick={handleDownload}
              disabled={!canDownload}
              className="flex-1 py-2.5 rounded-lg bg-indigo-500 hover:bg-indigo-600 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Saving…' : rendered || renderError ? 'Download' : 'Preparing photo…'}
            </button>
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
