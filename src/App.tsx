import { Suspense, useState, useRef, useEffect, useCallback } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { INITIAL_EDIT_STATE } from './constants'
import { useEditHistory } from './hooks/useEditHistory'
import { useIncomingPhotos } from './hooks/useIncomingPhotos'
import { useProjectSave } from './hooks/useProjectSave'
import { matchShortcut, takesTyping, type ShortcutId } from './state/shortcuts'
import { hasEdits } from './state/history'
import type { Project } from './state/projectStore'
import { openPhoto, toDataUrl } from './utils/openPhoto'
import { useFaceToolsRecovery } from './hooks/useFaceTools'
import { aiJobs } from './state/aiJobs'
import { useBusyAnnouncement } from './hooks/useBusyAnnouncement'
import { analyzeAndEnhance } from './utils/autoEnhance'
import { loadFaceMesh } from './utils/faceMesh'
import { announce } from './utils/announce'
import { spotForNewText } from './data/newText'
import { lazyPart, whenIdle } from './utils/lazyPart'
import { ImageUpload } from './components/ImageUpload'
import { EditorHeader } from './components/EditorHeader'
import { OpenPhotoStatus, type OpenPhotoMessage } from './components/OpenPhotoStatus'
import { ErrorBoundary } from './components/ErrorBoundary'
import { focusSectionLinks } from './components/sectionLinks'
import { SaveStatus } from './components/SaveStatus'
import type { EditorCanvasHandle } from './components/EditorCanvas'
import type { EditState, TextOverlay, FaceKeypoint, SelectionCommand } from './types'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

const EditorCanvas = lazyPart(() => import('./components/EditorCanvas').then((m) => m.EditorCanvas))
const EditorSidebar = lazyPart(() => import('./components/EditorSidebar').then((m) => m.EditorSidebar))
const MobileBottomTray = lazyPart(() => import('./components/MobileBottomTray').then((m) => m.MobileBottomTray))
const ShareModal = lazyPart(() => import('./components/ShareModal').then((m) => m.ShareModal))
const BeforeAfterCard = lazyPart(() => import('./components/BeforeAfterCard').then((m) => m.BeforeAfterCard))
const ExportDialog = lazyPart(() => import('./components/ExportDialog').then((m) => m.ExportDialog))
const CollageBuilder = lazyPart(() => import('./components/CollageBuilder').then((m) => m.CollageBuilder))
const BatchProcessor = lazyPart(() => import('./components/BatchProcessor').then((m) => m.BatchProcessor))
const OnboardingTour = lazyPart(() => import('./components/OnboardingTour').then((m) => m.OnboardingTour))
const ShortcutsOverlay = lazyPart(() => import('./components/ShortcutsOverlay').then((m) => m.ShortcutsOverlay))
const CompareSlider = lazyPart(() => import('./components/CompareSlider').then((m) => m.CompareSlider))

function EditorFallback() {
  return (
    <div className="flex-1 flex items-center justify-center text-zinc-500">
      <div className="text-center">
        <div className="animate-spin w-8 h-8 border-2 border-zinc-600 border-t-indigo-500 rounded-full mx-auto mb-3" />
        <p role="status" className="text-sm">Loading editor...</p>
      </div>
    </div>
  )
}

function newTextOverlay(existing: TextOverlay[]): TextOverlay {
  return {
    id: String(Date.now()),
    text: 'Text',
    ...spotForNewText(existing),
    fontSize: 32,
    color: '#ffffff',
    fontFamily: 'sans-serif',
    fontWeight: 'normal',
    fontStyle: 'normal',
    textShadow: false,
    opacity: 1,
    rotation: 0,
  }
}

/** blob: links stop working once their owner drops them; undo and autosave need the photo itself */
async function keepPhoto(src: string): Promise<string> {
  return src.startsWith('blob:') ? toDataUrl(await (await fetch(src)).blob()) : src
}

export default function App() {
  const [mode, setMode] = useState<'editor' | 'collage' | 'batch'>('editor')
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [opening, setOpening] = useState<boolean>(false)
  const [openMessage, setOpenMessage] = useState<OpenPhotoMessage | null>(null)
  const [showShareModal, setShowShareModal] = useState<boolean>(false)
  const [showBeforeAfter, setShowBeforeAfter] = useState<boolean>(false)
  const [showExportDialog, setShowExportDialog] = useState<boolean>(false)
  const [showCompare, setShowCompare] = useState<boolean>(false)
  const [showShortcutsOverlay, setShowShortcutsOverlay] = useState<boolean>(false)
  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const editorRef = useRef<EditorCanvasHandle | null>(null)
  const viewportRef = useRef<{ w: number; h: number }>({ w: 1000, h: 700 })
  const renderFull = useCallback(async () => {
    if (!editorRef.current) throw new Error('The editor is still loading')
    return editorRef.current.renderFull()
  }, [])
  const getOutputSize = useCallback(() => editorRef.current?.getOutputSize() ?? null, [])
  const editSelection = useCallback((op: SelectionCommand) => editorRef.current?.editSelection(op), [])

  const {
    imageSrc,
    originalImageSrc,
    editState,
    applyChange,
    applySliderChange,
    applyNestedSliderChange,
    replaceImage,
    openImage,
    undo,
    redo,
    reset,
    canUndo,
    canRedo,
    historyIndex,
    historyLength,
  } = useEditHistory(INITIAL_EDIT_STATE)

  const closeCompare = useCallback(() => setShowCompare(false), [])
  const frameOriginal = useCallback(async () => {
    const src = originalImageSrc ?? imageSrc
    if (!editorRef.current || !src) throw new Error('The editor is still loading')
    return editorRef.current.frameLikePreview(src)
  }, [originalImageSrc, imageSrc])

  const imageSrcRef = useRef<string | null>(imageSrc)
  useEffect(() => { imageSrcRef.current = imageSrc }, [imageSrc])
  /** The photo in its current crop without other edits, so advice doesn't depend on edits already made */
  const getUnedited = useCallback(async () => {
    if (!editorRef.current || !imageSrc) throw new Error('The editor is still loading')
    return editorRef.current.frameLikePreview(imageSrc)
  }, [imageSrc])

  const [beautyProcessing, setBeautyProcessing] = useState<boolean>(false)
  const [faceKeypoints, setFaceKeypoints] = useState<FaceKeypoint[] | null>(null)
  const faceToolsRecovery = useFaceToolsRecovery()
  const [showTour, setShowTour] = useState<boolean>(false)

  useBusyAnnouncement(beautyProcessing)

  const handleTourComplete = useCallback(() => setShowTour(false), [])

  const { saveState, saveChecked, savedProject, dismissSavedProject, clear } = useProjectSave(imageSrc, originalImageSrc, editState)

  useEffect(() => aiJobs.setPhoto(imageSrc), [imageSrc])

  // Saving the photo must also work if the connection drops later
  const hasPhoto = imageSrc !== null
  useEffect(() => {
    if (!hasPhoto) return
    return whenIdle(() => {
      // Safari never downloads a part again once it has failed, until the page is reloaded
      if (!navigator.onLine) return
      ExportDialog.preload()
      ShareModal.preload()
    })
  }, [hasPhoto])

  useEffect(() => {
    if (!imageSrc) {
      setFaceKeypoints(null)
      return
    }
    let stale = false
    loadFaceMesh().catch(() => undefined)
    const img = new Image()
    img.onload = () => {
      import('./utils/beautyPipeline').then(m => {
        // Don't keep the last photo's face. No face in this photo is not the same as not knowing yet.
        m.detectAndCacheKeypoints(img).then((kp) => kp ?? [], () => null).then(kp => {
          if (!stale) setFaceKeypoints(kp)
        })
      })
    }
    img.src = imageSrc
    return () => { stale = true }
  }, [imageSrc, faceToolsRecovery])

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  useEffect(() => {
    const handler = (e: Event) => setSwRegistration((e as CustomEvent<ServiceWorkerRegistration>).detail)
    window.addEventListener('sw-update-available', handler)
    // An update can already be waiting before this listener exists
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.getRegistration().then((reg) => { if (reg?.waiting) setSwRegistration(reg) }).catch(() => undefined)
    }
    return () => window.removeEventListener('sw-update-available', handler)
  }, [])

  const handleInstall = async (): Promise<void> => {
    if (!installPrompt) return
    installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  useEffect(() => {
    const toggleTool = (tool: NonNullable<EditState['drawingMode']>, clears: Partial<EditState> = {}): void =>
      applyChange((s: EditState) => ({ ...s, drawingMode: s.drawingMode === tool ? null : tool, ...clears }))
    const resizeBrush = (by: number): void =>
      applyChange((s: EditState) => ({ ...s, brushSize: Math.max(1, Math.min(50, (s.brushSize ?? 5) + by)) }))
    const noSelection = { selectionMask: null, selectionSize: null }

    const actions: Record<ShortcutId, () => void> = {
      undo,
      redo,
      brush: () => toggleTool('brush'),
      eraser: () => toggleTool('eraser'),
      heal: () => toggleTool('heal', { healSource: null }),
      blur: () => toggleTool('blur'),
      wand: () => toggleTool('wand', noSelection),
      picker: () => toggleTool('picker'),
      delete: () => editSelection('erase'),
      exit: () => applyChange({ drawingMode: null, healSource: null, ...noSelection }),
      smaller: () => resizeBrush(-5),
      bigger: () => resizeBrush(5),
      help: () => setShowShortcutsOverlay((v) => !v),
    }
    const mayRepeat: ReadonlySet<ShortcutId> = new Set(['undo', 'redo', 'smaller', 'bigger'])

    const handleKeyDown = (e: KeyboardEvent): void => {
      if (!imageSrc || mode !== 'editor' || takesTyping(document.activeElement as HTMLElement | null)) return
      const id = matchShortcut(e)
      if (!id || (e.repeat && !mayRepeat.has(id))) return
      // The overlay closes itself on Escape
      if (showShortcutsOverlay && id !== 'help') return
      if (id === 'delete' && !(editState.selectionMask && editState.drawingMode === 'wand')) return
      e.preventDefault()
      actions[id]()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [imageSrc, mode, showShortcutsOverlay, undo, redo, applyChange, editSelection, editState.drawingMode, editState.selectionMask])

  const handleImageLoad = (src: string): void => {
    openImage(src)
    dismissSavedProject()
    try {
      if (!localStorage.getItem('photosai-tour-completed')) {
        setTimeout(() => setShowTour(true), 600)
      }
    } catch { /* storage unavailable */ }
  }

  const handleAutoEnhance = async (): Promise<void> => {
    let unedited: HTMLCanvasElement
    try {
      unedited = await getUnedited()
    } catch {
      announce('The photo is still loading. Try again in a moment.')
      return
    }
    // Another photo may have been opened meanwhile
    if (imageSrcRef.current !== imageSrc) return
    const { beauty: beautyHint, reshape: reshapeHint, ...adjustments } = analyzeAndEnhance(unedited)
    applyChange((prev: EditState) => ({
      ...prev,
      ...adjustments,
      beauty: beautyHint
        ? { ...prev.beauty, ...beautyHint }
        : prev.beauty,
      faceReshape: reshapeHint
        ? { ...prev.faceReshape, ...reshapeHint }
        : prev.faceReshape,
    }))
    announce('Photo enhanced')
  }

  const isEdited = (p: Pick<Project, 'imageSrc' | 'originalImageSrc' | 'editState'>): boolean =>
    p.imageSrc !== p.originalImageSrc || hasEdits(p.editState, INITIAL_EDIT_STATE)
  const openHasEdits = !!imageSrc && !!originalImageSrc && isEdited({ imageSrc, originalImageSrc, editState })

  const handleFile = async (file: File): Promise<void> => {
    if (opening) return
    setOpening(true)
    setOpenMessage(null)
    try {
      const { blob, note } = await openPhoto(file)
      const src = await toDataUrl(blob)
      setOpening(false)
      const question = openHasEdits ? 'Open this photo? Your edits to the current one will be lost.'
        : savedProject && !imageSrc && isEdited(savedProject) ? 'Open this photo? Your unsaved project will be deleted.'
          : null
      if (question && !window.confirm(question)) return
      handleImageLoad(src)
      if (note) setOpenMessage({ kind: 'note', text: note })
    } catch (err: unknown) {
      setOpening(false)
      setOpenMessage({ kind: 'error', text: err instanceof Error ? err.message : 'This photo could not be opened.' })
    }
  }

  const dialogOpen = showShareModal || showBeforeAfter || showExportDialog || showCompare || showShortcutsOverlay || showTour
  const dragging = useIncomingPhotos(mode === 'editor' && !dialogOpen ? ([file]) => void handleFile(file) : null)
  const openPhotoStatus = <OpenPhotoStatus dragging={dragging} loading={opening} message={openMessage} onDismiss={() => setOpenMessage(null)} />

  const handleNewImage = (): void => {
    if (openHasEdits && !window.confirm('Close this photo? Your edits will be lost.')) return
    setOpenMessage(null)
    openImage(null)
    clear()
    // Remembered faces are filed under the photo's data, which would stay in memory
    import('./utils/beautyPipeline').then((m) => m.invalidateFaceCache()).catch(() => undefined)
  }

  const handleRestore = (): void => {
    if (!savedProject) return
    openImage(savedProject.imageSrc, savedProject.originalImageSrc, savedProject.editState)
    dismissSavedProject()
  }

  const handleImageReplace = async (src: string): Promise<void> => {
    try {
      replaceImage(await keepPhoto(src))
    } catch {
      window.alert('The new version of your photo could not be opened. Please try again.')
    }
  }

  const closeDialogs = (): void => {
    setShowCompare(false)
    setShowShareModal(false)
    setShowBeforeAfter(false)
    setShowExportDialog(false)
    setShowShortcutsOverlay(false)
    setShowTour(false)
  }

  const handleDownload = (): void => setShowExportDialog(true)

  const handleUpdate = (): void => {
    const waiting = swRegistration?.waiting
    if (waiting) {
      waiting.postMessage('SKIP_WAITING')
    }
  }

  if (mode === 'collage') {
    return (
      <ErrorBoundary onClose={() => setMode('editor')}>
      <Suspense fallback={<EditorFallback />}>
        <CollageBuilder
          onComplete={(dataUrl: string) => {
            handleImageLoad(dataUrl)
            setMode('editor')
          }}
          onBack={() => setMode('editor')}
        />
      </Suspense>
      </ErrorBoundary>
    )
  }

  if (mode === 'batch') {
    return (
      <ErrorBoundary onClose={() => setMode('editor')}>
      <Suspense fallback={<EditorFallback />}>
        <BatchProcessor
          editState={editState}
          viewport={viewportRef.current}
          onBack={() => setMode('editor')}
        />
      </Suspense>
      </ErrorBoundary>
    )
  }

  if (!imageSrc) {
    return (
      <main className={`min-h-dvh flex flex-col items-center justify-center px-6 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] ${saveChecked ? '' : 'invisible'}`}>
        {openPhotoStatus}
        {swRegistration && (
          <div className="fixed top-0 inset-x-0 flex items-center justify-center gap-3 px-4 py-2 bg-indigo-500 text-white text-sm font-medium z-50">
            <span role="status">A new version is available!</span>
            <button onClick={handleUpdate} className="px-3 py-1 bg-zinc-900 text-indigo-400 rounded-lg text-xs font-semibold hover:bg-zinc-800 transition-colors">Update Now</button>
            <button onClick={() => setSwRegistration(null)}
            aria-label="Dismiss" className="px-2 py-1 text-white text-lg leading-none">×</button>
          </div>
        )}
        <h1 className="text-4xl font-bold tracking-tight mb-1">
          <span className="text-indigo-400">Photos</span><span className="text-zinc-200">AI</span>
        </h1>
        <p className="text-zinc-500 text-sm mb-8">AI-powered photo editing in your browser</p>
        {savedProject && (
          <div className="mb-4 p-4 bg-zinc-800 border border-zinc-700 rounded-xl text-center">
            <p className="text-zinc-300 text-sm mb-2">You have an unsaved project</p>
            <div className="flex gap-2 justify-center">
              <button onClick={handleRestore} className="px-4 py-2 bg-indigo-500 text-white rounded-lg text-sm font-medium">Restore</button>
              <button onClick={clear} className="px-4 py-2 bg-zinc-700 text-zinc-300 rounded-lg text-sm">Discard</button>
            </div>
          </div>
        )}
        <div className="w-full max-w-md">
          <ImageUpload onFile={(file) => void handleFile(file)} loading={opening} />
          {installPrompt && (
            <button
              onClick={handleInstall}
              className="mt-4 px-4 py-2 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30 rounded-lg text-sm transition-colors w-full"
            >
              Install App for Offline Use
            </button>
          )}
          <button
            onClick={() => setMode('collage')}
            className="w-full mt-4 px-4 py-3 bg-zinc-800 border border-zinc-700 hover:border-indigo-500/50 rounded-xl text-zinc-300 hover:text-indigo-400 transition-colors"
          >
            Create Collage
          </button>
          <button
            onClick={() => setMode('batch')}
            className="w-full mt-2 px-4 py-3 bg-zinc-800 border border-zinc-700 hover:border-purple-500/50 rounded-xl text-zinc-300 hover:text-purple-400 transition-colors"
          >
            Edit Multiple Photos
          </button>
        </div>
      </main>
    )
  }

  const addTextOverlay = (): void =>
    applyChange((s: EditState) => ({
      ...s,
      textOverlays: [...(s.textOverlays || []), newTextOverlay(s.textOverlays || [])],
    }))

  return (
    <div className="h-dvh flex flex-col overflow-hidden safe-area-top safe-area-x">
      {swRegistration && (
        <div className="flex items-center justify-center gap-3 px-4 py-2 bg-indigo-500 text-white text-sm font-medium">
          <span role="status">A new version is available!</span>
          <button
            onClick={handleUpdate}
            className="px-3 py-1 bg-zinc-900 text-indigo-400 rounded-lg text-xs font-semibold hover:bg-zinc-800 transition-colors"
          >
            Update Now
          </button>
          <button
            onClick={() => setSwRegistration(null)}
            aria-label="Dismiss"
            className="px-2 py-1 text-white text-lg leading-none"
          >
            ×
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={focusSectionLinks}
        className="sr-only lg:focus:not-sr-only lg:focus:absolute lg:focus:z-[60] lg:focus:top-2 lg:focus:left-2 max-lg:hidden px-3 py-1.5 text-xs font-medium bg-indigo-500 text-white rounded-lg"
      >
        Skip to editing tools
      </button>
      <EditorHeader
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        showCompare={showCompare}
        onToggleCompare={() => setShowCompare((v) => !v)}
        onAutoEnhance={() => void handleAutoEnhance()}
        onNewImage={handleNewImage}
        onDownload={handleDownload}
        onShare={() => setShowShareModal(true)}
        onBatch={() => setMode('batch')}
        onResetAll={reset}
        onOpenShortcuts={() => setShowShortcutsOverlay(true)}
        renderFull={renderFull}
      />
      <SaveStatus saveState={saveState} />

      <div className="flex-1 flex flex-col lg:flex-row lg:gap-4 lg:p-4 min-h-0 overflow-hidden relative">
        <Suspense fallback={<EditorFallback />}>
          <EditorCanvas
            imageSrc={imageSrc}
            editState={editState}
            canvasRef={canvasRef}
            handleRef={editorRef}
            viewportRef={viewportRef}
            faceKeypoints={faceKeypoints}
            historyIndex={historyIndex}
            onApplyChange={applyChange}
            onBeautyProcessingChange={setBeautyProcessing}
          />

          {/* Desktop sidebar */}
          <div className="hidden lg:flex flex-shrink-0 min-h-0 max-h-full">
            <EditorSidebar
              editState={editState}
              applyChange={applyChange}
              applySliderChange={applySliderChange}
              applyNestedSliderChange={applyNestedSliderChange}
              beautyProcessing={beautyProcessing}
              faceKeypoints={faceKeypoints}
              onAddText={addTextOverlay}
              historyIndex={historyIndex}
              historyLength={historyLength}
              imageSrc={imageSrc}
              onImageReplace={handleImageReplace}
              canvasRef={canvasRef}
              getUnedited={getUnedited}
              onApplyChange={applyChange}
              onEditSelection={editSelection}
            />
          </div>

          {/* Mobile bottom tray */}
          <MobileBottomTray
            editState={editState}
            applyChange={applyChange}
            applySliderChange={applySliderChange}
            applyNestedSliderChange={applyNestedSliderChange}
            beautyProcessing={beautyProcessing}
            faceKeypoints={faceKeypoints}
            onAddText={addTextOverlay}
            imageSrc={imageSrc}
            onImageReplace={handleImageReplace}
            canvasRef={canvasRef}
            getUnedited={getUnedited}
            onApplyChange={applyChange}
            onEditSelection={editSelection}
          />
        </Suspense>
      </div>

      {openPhotoStatus}
      <ErrorBoundary onClose={closeDialogs}>
      <Suspense fallback={null}>
        {showTour && <OnboardingTour active onComplete={handleTourComplete} />}
        {showCompare && (
          <CompareSlider
            canvasRef={canvasRef}
            getOriginal={frameOriginal}
            visible={showCompare}
            onClose={closeCompare}
          />
        )}
        {showShareModal && (
          <ShareModal
            renderFull={renderFull}
            onClose={() => setShowShareModal(false)}
            onBeforeAfter={() => { setShowShareModal(false); setShowBeforeAfter(true) }}
            onSave={() => { setShowShareModal(false); setShowExportDialog(true) }}
          />
        )}
        {showBeforeAfter && originalImageSrc && (
          <BeforeAfterCard
            originalSrc={originalImageSrc}
            renderFull={renderFull}
            onClose={() => setShowBeforeAfter(false)}
          />
        )}
        {showExportDialog && (
          <ExportDialog
            renderFull={renderFull}
            getOutputSize={getOutputSize}
            onClose={() => setShowExportDialog(false)}
          />
        )}
        {showShortcutsOverlay && <ShortcutsOverlay visible onClose={() => setShowShortcutsOverlay(false)} />}
      </Suspense>
      </ErrorBoundary>
      <Analytics />
      <SpeedInsights />
    </div>
  )
}
