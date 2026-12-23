import React, { useState, useCallback, useEffect } from 'react'
import type { RenderResult } from '../render/renderImage'
import { computeExportPlacement } from '../utils/exportGeometry'
import {
  canvasToBlob,
  copyImageToClipboard,
  describeCopyError,
  describeShareError,
  downloadBlob,
  shareNative,
  supportsNativeShare,
} from '../utils/shareUtils'
import { useDialogKeys } from '../utils/useDialogKeys'
import { describePrepareError, usePrepared } from '../utils/usePrepared'

type Layout = 'side-by-side' | 'top-bottom' | 'split-diagonal' | 'swipe-line'

interface BeforeAfterCardProps {
  originalSrc: string
  renderFull: () => Promise<RenderResult>
  onClose: () => void
}

const WATERMARK_HEIGHT = 40
const WATERMARK_BG = 'rgba(0,0,0,0.75)'
const WATERMARK_TEXT = 'Edited with PhotosAI  ✦  photosai.vercel.app'
const LABEL_FONT = 'bold 18px system-ui, -apple-system, sans-serif'
const WATERMARK_FONT = '14px system-ui, -apple-system, sans-serif'
const GAP = 8
/** Longest side of each photo on the card, in pixels */
const MAX_PHOTO_SIZE = 1200

const LAYOUTS: { id: Layout; label: string; icon: React.ReactNode }[] = [
  {
    id: 'side-by-side',
    label: 'Side by Side',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <line x1="12" y1="3" x2="12" y2="21" />
      </svg>
    ),
  },
  {
    id: 'top-bottom',
    label: 'Top / Bottom',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <line x1="3" y1="12" x2="21" y2="12" />
      </svg>
    ),
  },
  {
    id: 'split-diagonal',
    label: 'Diagonal',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <line x1="21" y1="3" x2="3" y2="21" />
      </svg>
    ),
  },
  {
    id: 'swipe-line',
    label: 'Swipe',
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <line x1="12" y1="3" x2="12" y2="21" />
        <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
]

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The original photo could not be opened'))
    img.src = src
  })
}

interface CardPhotos {
  before: HTMLCanvasElement
  after: HTMLCanvasElement
}

/** Both photos at card size. The original is cropped to the edited shape so it is not stretched. */
async function prepareCardPhotos(originalSrc: string, renderFull: () => Promise<RenderResult>): Promise<CardPhotos> {
  const [original, { canvas: edited }] = await Promise.all([loadImage(originalSrc), renderFull()])
  const scale = Math.min(1, MAX_PHOTO_SIZE / Math.max(edited.width, edited.height))
  const size = {
    w: Math.max(1, Math.round(edited.width * scale)),
    h: Math.max(1, Math.round(edited.height * scale)),
  }
  const draw = (photo: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement => {
    const canvas = document.createElement('canvas')
    canvas.width = size.w
    canvas.height = size.h
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    const p = computeExportPlacement({ w: photo.width, h: photo.height }, size, 'fill')
    ctx.drawImage(photo, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh)
    return canvas
  }
  return { before: draw(original), after: draw(edited) }
}

function drawCard(layout: Layout, { before, after }: CardPhotos): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  switch (layout) {
    case 'side-by-side':
      generateSideBySide(ctx, before, after)
      break
    case 'top-bottom':
      generateTopBottom(ctx, before, after)
      break
    case 'split-diagonal':
      generateDiagonal(ctx, before, after)
      break
    case 'swipe-line':
      generateSwipeLine(ctx, before, after)
      break
  }
  return canvas
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
) {
  ctx.font = LABEL_FONT
  const metrics = ctx.measureText(text)
  const padX = 12
  const padY = 6
  const w = metrics.width + padX * 2
  const h = 28

  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y, w, h, 6)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillText(text, x, y + padY)
}

function drawWatermark(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
) {
  const barY = canvasHeight - WATERMARK_HEIGHT
  ctx.fillStyle = WATERMARK_BG
  ctx.fillRect(0, barY, canvasWidth, WATERMARK_HEIGHT)

  const centerX = canvasWidth / 2
  const centerY = barY + WATERMARK_HEIGHT / 2

  ctx.font = WATERMARK_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const textMetrics = ctx.measureText(WATERMARK_TEXT)
  const dotRadius = 4
  const dotOffset = textMetrics.width / 2 + 12

  ctx.fillStyle = '#9333ea'
  ctx.beginPath()
  ctx.arc(centerX - dotOffset, centerY, dotRadius, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#ffffff'
  ctx.fillText(WATERMARK_TEXT, centerX, centerY)
}

function generateSideBySide(
  ctx: CanvasRenderingContext2D,
  origImg: HTMLCanvasElement,
  editedImg: HTMLCanvasElement,
) {
  const imgW = Math.max(origImg.width, editedImg.width)
  const imgH = Math.max(origImg.height, editedImg.height)
  const totalW = imgW * 2 + GAP
  const totalH = imgH + WATERMARK_HEIGHT

  ctx.canvas.width = Math.max(1200, totalW)
  ctx.canvas.height = totalH

  const scale = ctx.canvas.width / totalW
  const scaledW = imgW * scale
  const scaledH = imgH * scale
  ctx.canvas.height = scaledH + WATERMARK_HEIGHT

  ctx.fillStyle = '#18181b'
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  const gapScaled = GAP * scale
  ctx.drawImage(origImg, 0, 0, scaledW, scaledH)
  ctx.drawImage(editedImg, scaledW + gapScaled, 0, scaledW, scaledH)

  drawLabel(ctx, 'BEFORE', scaledW / 2, 16)
  drawLabel(ctx, 'AFTER', scaledW + gapScaled + scaledW / 2, 16)
  drawWatermark(ctx, ctx.canvas.width, ctx.canvas.height)
}

function generateTopBottom(
  ctx: CanvasRenderingContext2D,
  origImg: HTMLCanvasElement,
  editedImg: HTMLCanvasElement,
) {
  const imgW = Math.max(origImg.width, editedImg.width)
  const imgH = Math.max(origImg.height, editedImg.height)
  const totalW = imgW

  const targetW = Math.max(1200, totalW)
  const scale = targetW / totalW
  const scaledW = imgW * scale
  const scaledH = imgH * scale
  const gapScaled = GAP * scale

  ctx.canvas.width = targetW
  ctx.canvas.height = scaledH * 2 + gapScaled + WATERMARK_HEIGHT

  ctx.fillStyle = '#18181b'
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  ctx.drawImage(origImg, 0, 0, scaledW, scaledH)
  ctx.drawImage(editedImg, 0, scaledH + gapScaled, scaledW, scaledH)

  drawLabel(ctx, 'BEFORE', scaledW / 2, 16)
  drawLabel(ctx, 'AFTER', scaledW / 2, scaledH + gapScaled + 16)
  drawWatermark(ctx, ctx.canvas.width, ctx.canvas.height)
}

function generateDiagonal(
  ctx: CanvasRenderingContext2D,
  origImg: HTMLCanvasElement,
  editedImg: HTMLCanvasElement,
) {
  const w = editedImg.width
  const h = editedImg.height + WATERMARK_HEIGHT

  ctx.canvas.width = w
  ctx.canvas.height = h

  ctx.drawImage(editedImg, 0, 0)

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(w, 0)
  ctx.lineTo(0, editedImg.height)
  ctx.closePath()
  ctx.clip()
  ctx.drawImage(origImg, 0, 0, w, editedImg.height)
  ctx.restore()

  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(w, 0)
  ctx.lineTo(0, editedImg.height)
  ctx.stroke()

  drawLabel(ctx, 'BEFORE', w * 0.25, editedImg.height * 0.15)
  drawLabel(ctx, 'AFTER', w * 0.75, editedImg.height * 0.75)
  drawWatermark(ctx, w, h)
}

function generateSwipeLine(
  ctx: CanvasRenderingContext2D,
  origImg: HTMLCanvasElement,
  editedImg: HTMLCanvasElement,
) {
  const w = editedImg.width
  const imgH = editedImg.height
  const h = imgH + WATERMARK_HEIGHT
  const splitX = Math.round(w / 2)

  ctx.canvas.width = w
  ctx.canvas.height = h

  ctx.drawImage(editedImg, 0, 0)

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, splitX, imgH)
  ctx.clip()
  ctx.drawImage(origImg, 0, 0, w, imgH)
  ctx.restore()

  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(splitX, 0)
  ctx.lineTo(splitX, imgH)
  ctx.stroke()

  const handleY = imgH / 2
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(splitX, handleY, 16, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#3f3f46'
  ctx.beginPath()
  ctx.moveTo(splitX - 6, handleY - 5)
  ctx.lineTo(splitX - 2, handleY)
  ctx.lineTo(splitX - 6, handleY + 5)
  ctx.closePath()
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(splitX + 6, handleY - 5)
  ctx.lineTo(splitX + 2, handleY)
  ctx.lineTo(splitX + 6, handleY + 5)
  ctx.closePath()
  ctx.fill()

  drawLabel(ctx, 'BEFORE', splitX / 2, 16)
  drawLabel(ctx, 'AFTER', splitX + (w - splitX) / 2, 16)
  drawWatermark(ctx, w, h)
}

interface Card {
  layout: Layout
  blob: Blob
  url: string
}

export function BeforeAfterCard({ originalSrc, renderFull, onClose }: BeforeAfterCardProps) {
  const [layout, setLayout] = useState<Layout>('side-by-side')
  const [card, setCard] = useState<Card | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const hasNativeShare = supportsNativeShare()

  const preparePhotos = useCallback(() => prepareCardPhotos(originalSrc, renderFull), [originalSrc, renderFull])
  const { value: photos, error: prepareError, retry } = usePrepared(preparePhotos)
  const readyCard = card?.layout === layout ? card : null

  useEffect(() => {
    if (!photos) return
    let cancelled = false
    let url: string | null = null

    const generate = async (): Promise<void> => {
      try {
        const blob = await canvasToBlob(drawCard(layout, photos))
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setCard({ layout, blob, url })
      } catch (e: unknown) {
        console.error('Could not create the before/after card', e)
        if (!cancelled) setError(describePrepareError(e))
      }
    }
    void generate()

    return () => {
      cancelled = true
      setCard(null)
      if (url) URL.revokeObjectURL(url)
    }
  }, [layout, photos])

  useDialogKeys(onClose)

  const showStatus = (message: string): void => {
    setStatus(message)
    setTimeout(() => setStatus(null), 2000)
  }

  const handleDownload = (): void => {
    if (!readyCard) return
    setError(null)
    downloadBlob(readyCard.blob, `photosai-before-after-${layout}.png`)
    showStatus('Downloaded!')
  }

  const handleCopy = async (): Promise<void> => {
    if (!readyCard) return
    try {
      setError(null)
      await copyImageToClipboard(readyCard.blob)
      showStatus('Copied!')
    } catch (e: unknown) {
      setError(describeCopyError(e))
    }
  }

  const handleShare = async (): Promise<void> => {
    if (!readyCard) return
    try {
      setError(null)
      await shareNative(readyCard.blob)
      onClose()
    } catch (e: unknown) {
      setError(describeShareError(e))
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={(e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 shrink-0">
          <h2 className="text-lg font-semibold text-zinc-100">Before / After Card</h2>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-200 transition-colors text-xl leading-none"
          >
            &times;
          </button>
        </div>

        {/* Layout selector */}
        <div className="px-5 pb-3 flex gap-2 shrink-0 flex-wrap">
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              onClick={() => { setLayout(l.id); setError(null) }}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                layout === l.id
                  ? 'bg-purple-600 text-white'
                  : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {l.icon}
              <span className="hidden sm:inline">{l.label}</span>
            </button>
          ))}
        </div>

        {/* Error */}
        {(prepareError || error) && (
          <div role="alert" className="mx-5 mb-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm shrink-0">
            {prepareError || error}
            {prepareError && (
              <button onClick={retry} className="ml-2 underline hover:text-red-300">Try again</button>
            )}
          </div>
        )}

        {/* Preview */}
        <div className="px-5 pb-4 flex-1 min-h-0 flex items-center justify-center overflow-auto">
          {readyCard ? (
            <img
              src={readyCard.url}
              alt={`Before/After ${layout}`}
              className="max-w-full max-h-[50vh] rounded-lg border border-zinc-700/50 object-contain"
              draggable={false}
            />
          ) : (
            <div className="flex items-center justify-center h-48 text-zinc-500 text-sm">
              {prepareError || error ? 'No preview' : 'Generating preview…'}
            </div>
          )}
        </div>

        {/* Status toast */}
        {status && (
          <div className="mx-5 mb-2 px-3 py-2 rounded-lg bg-green-500/10 border border-green-500/30 text-green-400 text-sm text-center shrink-0">
            {status}
          </div>
        )}

        {/* Actions */}
        <div className="px-5 pb-5 flex gap-3 shrink-0">
          <button
            onClick={handleDownload}
            disabled={!readyCard}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            Download
          </button>

          <button
            onClick={handleCopy}
            disabled={!readyCard}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
            </svg>
            Copy
          </button>

          {hasNativeShare && (
            <button
              onClick={handleShare}
              disabled={!readyCard}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" />
                <polyline points="16 6 12 2 8 6" />
                <line x1="12" y1="2" x2="12" y2="15" />
              </svg>
              Share
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
