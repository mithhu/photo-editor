import { useState, useCallback, useEffect, useMemo, useRef, type ChangeEvent } from 'react'
import { batchFileName, describeSkippedEdits, editsForBatch, encodeBatchImage, renderForBatch } from '../render/batch'
import { announce } from '../utils/announce'
import type { Size } from '../render/layout'
import type { EditState } from '../types'

// Same limits as opening a single photo (ImageUpload.tsx)
const MAX_FILE_SIZE = 20 * 1024 * 1024
const MAX_DIMENSION = 8192

interface BatchItem {
  id: number
  name: string
  /** Object URL of the original; empty if the file was rejected before opening it */
  src: string
  status: 'ready' | 'rejected' | 'done' | 'failed'
  /** Why it was rejected or failed, or a remark about the result */
  message?: string
  /** Object URL and file name of the edited photo */
  resultUrl?: string
  resultName?: string
}

interface BatchProgress {
  current: number
  total: number
}

interface BatchProcessorProps {
  editState: EditState
  /** Space the editor's preview had, so text and frames keep their relative size */
  viewport: Size
  onBack: () => void
}

let nextId = 0

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function loadPhoto(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => (img.naturalWidth && img.naturalHeight ? resolve(img) : reject(new Error('This image has no size')))
    img.onerror = () => reject(new Error('Could not open this file. It may be damaged or not a supported photo'))
    img.src = src
  })
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : 'Something went wrong')

async function openFile(file: File): Promise<BatchItem> {
  const item: BatchItem = { id: ++nextId, name: file.name, src: '', status: 'rejected' }
  if (!file.type.startsWith('image/')) return { ...item, message: 'Not a photo' }
  if (file.size > MAX_FILE_SIZE) {
    return { ...item, message: `Too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). The limit is 20 MB` }
  }
  const src = URL.createObjectURL(file)
  try {
    const { naturalWidth: w, naturalHeight: h } = await loadPhoto(src)
    if (w > MAX_DIMENSION || h > MAX_DIMENSION) throw new Error(`Too large (${w}×${h}). The limit is ${MAX_DIMENSION}px per side`)
    return { ...item, src, status: 'ready' }
  } catch (err: unknown) {
    URL.revokeObjectURL(src)
    return { ...item, message: messageOf(err) }
  }
}

function releaseUrls(item: BatchItem): void {
  if (item.src) URL.revokeObjectURL(item.src)
  if (item.resultUrl) URL.revokeObjectURL(item.resultUrl)
}

export function BatchProcessor({ editState, viewport, onBack }: BatchProcessorProps): React.JSX.Element {
  const [items, setItems] = useState<BatchItem[]>([])
  const [processing, setProcessing] = useState<boolean>(false)
  const [cancelling, setCancelling] = useState<boolean>(false)
  const [progress, setProgress] = useState<BatchProgress>({ current: 0, total: 0 })
  const [downloading, setDownloading] = useState<boolean>(false)
  const cancelRef = useRef<boolean>(false)
  const mountedRef = useRef<boolean>(true)
  const itemsRef = useRef<BatchItem[]>(items)

  const skippedEdits = useMemo(() => describeSkippedEdits(editState), [editState])
  const waiting = items.filter((item) => item.status === 'ready' || item.status === 'failed')
  const finished = items.filter((item) => item.status === 'done')

  useEffect(() => { itemsRef.current = items }, [items])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      cancelRef.current = true
      itemsRef.current.forEach(releaseUrls)
    }
  }, [])

  const handleFileSelect = useCallback(async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const selected = Array.from(e.target.files || [])
    e.target.value = ''
    let rejected = 0
    for (const file of selected) {
      const item = await openFile(file)
      if (!mountedRef.current) {
        releaseUrls(item)
        return
      }
      setItems((prev) => [...prev, item])
      if (item.status === 'rejected') rejected++
    }
    const added = selected.length - rejected
    announce(`${added} photo${added === 1 ? '' : 's'} added${rejected ? `, ${rejected} could not be opened` : ''}`)
  }, [])

  const removeItem = useCallback((item: BatchItem): void => {
    releaseUrls(item)
    setItems((prev) => prev.filter((i) => i.id !== item.id))
  }, [])

  const clearAll = useCallback((): void => {
    items.forEach(releaseUrls)
    setItems([])
  }, [items])

  const processAll = useCallback(async (): Promise<void> => {
    const edits = editsForBatch(editState)
    const taken = new Set(finished.map((item) => item.resultName!.toLowerCase()))
    cancelRef.current = false
    setCancelling(false)
    setProcessing(true)
    announce('Editing your photos')
    let done = 0
    let failed = 0

    for (let i = 0; i < waiting.length && !cancelRef.current; i++) {
      const { id, name, src } = waiting[i]
      setProgress({ current: i + 1, total: waiting.length })
      // Rendering blocks the page, so give it a moment to show progress and take clicks.
      await pause(30)
      if (cancelRef.current) break
      let update: Partial<BatchItem>
      try {
        const { canvas, note } = await renderForBatch(await loadPhoto(src), edits, viewport)
        const blob = await encodeBatchImage(canvas)
        // Browsers can hold on to a canvas's memory long after its last use.
        canvas.width = canvas.height = 0
        if (!mountedRef.current) return
        update = {
          status: 'done',
          message: note ?? undefined,
          resultUrl: URL.createObjectURL(blob),
          resultName: batchFileName(name, blob.type, taken),
        }
        done++
      } catch (err: unknown) {
        update = { status: 'failed', message: messageOf(err) }
        failed++
      }
      if (!mountedRef.current) return
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...update } : item)))
    }

    setProcessing(false)
    announce(`${done} photo${done === 1 ? '' : 's'} edited${failed ? `, ${failed} failed` : ''}`)
  }, [waiting, finished, editState, viewport])

  const cancel = useCallback((): void => {
    cancelRef.current = true
    setCancelling(true)
  }, [])

  const downloadAll = useCallback(async (): Promise<void> => {
    setDownloading(true)
    for (const item of finished) {
      const a = document.createElement('a')
      a.href = item.resultUrl!
      a.download = item.resultName!
      a.click()
      // Browsers drop downloads that start at the same moment.
      await pause(200)
    }
    setDownloading(false)
  }, [finished])

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-zinc-950 safe-area-top safe-area-x touch-targets">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800 bg-zinc-900/80 shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="shrink-0 text-sm text-zinc-400 hover:text-zinc-200 transition-colors">
            <span aria-hidden>←</span> Back
          </button>
          <h1 className="text-xl font-bold text-indigo-400">Edit Multiple Photos</h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-zinc-500">
            {items.length} image{items.length !== 1 ? 's' : ''}
          </span>
          {finished.length > 0 && (
            <button
              onClick={downloadAll}
              disabled={downloading || processing}
              className="px-4 py-2 text-sm bg-indigo-500 hover:bg-indigo-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {downloading ? 'Downloading...' : 'Download All'}
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <p className="text-zinc-500 mb-4">Select images to apply current edits to all of them</p>
            {skippedEdits && <p className="text-xs text-zinc-500 mb-4 text-center">{skippedEdits}</p>}
            <label className="has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-300 has-[:focus-visible]:outline-offset-2 relative flex items-center px-6 py-3 bg-indigo-500 hover:bg-indigo-600 text-white font-medium rounded-xl cursor-pointer transition-colors">
              Select Images
              <input type="file" accept="image/*" multiple onChange={handleFileSelect} className="sr-only" />
            </label>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 mb-4">
              <label className="has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-300 has-[:focus-visible]:outline-offset-2 relative flex items-center px-4 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg cursor-pointer transition-colors border border-zinc-700">
                + Add More
                <input type="file" accept="image/*" multiple onChange={handleFileSelect} className="sr-only" />
              </label>
              <button
                onClick={processAll}
                disabled={processing || waiting.length === 0}
                className="px-4 py-2 text-sm bg-purple-500/20 hover:bg-purple-500/30 text-purple-400 border border-purple-500/30 rounded-lg transition-colors disabled:opacity-50"
              >
                {processing
                  ? `Processing ${progress.current}/${progress.total}...`
                  : 'Apply Edits to All'}
              </button>
              {processing ? (
                <button
                  onClick={cancel}
                  disabled={cancelling}
                  className="px-4 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 text-zinc-400 rounded-lg transition-colors disabled:opacity-50"
                >
                  {cancelling ? 'Stopping...' : 'Cancel'}
                </button>
              ) : (
                <button
                  onClick={clearAll}
                  className="px-4 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 text-zinc-400 rounded-lg transition-colors"
                >
                  Clear All
                </button>
              )}
            </div>

            {skippedEdits && <p className="text-xs text-zinc-500 mb-4">{skippedEdits}</p>}

            {processing && (
              <div className="mb-4">
                <div role="progressbar" aria-label="Photos edited" aria-valuenow={progress.current} aria-valuemin={0} aria-valuemax={progress.total} className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-500 rounded-full transition-all duration-300"
                    style={{ width: `${(progress.current / progress.total) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-zinc-500 mt-1">
                  Photo {progress.current} of {progress.total}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {items.map((item) => (
                <div key={item.id} className="relative group">
                  {item.src ? (
                    <img
                      src={item.resultUrl || item.src}
                      alt={item.name}
                      decoding="async"
                      className="w-full aspect-square object-cover rounded-lg border border-zinc-700"
                    />
                  ) : (
                    <div className="w-full aspect-square rounded-lg border border-zinc-700 bg-zinc-900" />
                  )}
                  {(item.status === 'rejected' || item.status === 'failed') && (
                    <div className="absolute inset-0 bg-red-900/50 flex items-center justify-center rounded-lg p-2">
                      <p className="text-xs text-red-200 text-center">{item.message}</p>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-black/60 px-2 py-1 rounded-b-lg">
                    <p className="text-xs text-zinc-300 truncate">{item.name}</p>
                    {item.status === 'done' && item.message && <p className="text-xs text-amber-300">{item.message}</p>}
                  </div>
                  {item.status === 'done' && (
                    <div className="absolute top-1 right-1">
                      <span role="img" aria-label="Edited" className="text-xs bg-green-700 text-white px-1.5 py-0.5 rounded-full">✓</span>
                    </div>
                  )}
                  {!processing && item.status !== 'done' && (
                    <button
                      onClick={() => removeItem(item)}
                      aria-label={`Remove ${item.name}`}
                      className="absolute top-1 right-1 dot w-6 h-6 pointer-coarse:w-8 pointer-coarse:h-8 bg-red-600 text-white rounded-full text-xs opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  )
}
