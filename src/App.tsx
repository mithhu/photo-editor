import { Suspense, useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { INITIAL_EDIT_STATE } from './constants'
import { useEditHistory } from './hooks/useEditHistory'
import { useHash } from './hooks/useHash'
import { useIncomingPhotos } from './hooks/useIncomingPhotos'
import { useProjectSave } from './hooks/useProjectSave'
import { matchShortcut, takesTyping, type ShortcutId } from './state/shortcuts'
import { isEdited } from './state/projectStore'
import { getPhotoWork } from './state/photoWork'
import { changeToolSize } from './state/toolSize'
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
import { SourceLinks } from './components/SourceLinks'
import { EditorHeader } from './components/EditorHeader'
import { OpenPhotoStatus, type OpenPhotoMessage } from './components/OpenPhotoStatus'
import { ErrorBoundary } from './components/ErrorBoundary'
import { focusSectionLinks } from './components/sectionLinks'
import { SaveStatus } from './components/SaveStatus'
import { SavedProjects } from './components/SavedProjects'
import { UpdateNotice } from './components/UpdateNotice'
import { photoThumbnail } from './utils/photoThumbnail'
import type { EditorCanvasHandle } from './components/EditorCanvas'
import type { RenderOptions } from './render/renderImage'
import type { EditState, TextOverlay, FaceKeypoint, SelectionCommand } from './types'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

const EditorCanvas = lazyPart(() => import('./components/EditorCanvas').then((m) => m.EditorCanvas))
const EditorSidebar = lazyPart(() => import('./components/EditorSidebar').then((m) => m.EditorSidebar))
const SimpleTools = lazyPart(() => import('./components/SimpleTools').then((m) => m.SimpleTools))
const MobileBottomTray = lazyPart(() => import('./components/MobileBottomTray').then((m) => m.MobileBottomTray))
const ShareModal = lazyPart(() => import('./components/ShareModal').then((m) => m.ShareModal))
const BeforeAfterCard = lazyPart(() => import('./components/BeforeAfterCard').then((m) => m.BeforeAfterCard))
const ExportDialog = lazyPart(() => import('./components/ExportDialog').then((m) => m.ExportDialog))
const CollageBuilder = lazyPart(() => import('./components/CollageBuilder').then((m) => m.CollageBuilder))
const BatchProcessor = lazyPart(() => import('./components/BatchProcessor').then((m) => m.BatchProcessor))
const FixPhotos = lazyPart(() => import('./components/FixPhotos').then((m) => m.FixPhotos))
const SpeedPage = lazyPart(() => import('./components/SpeedPage').then((m) => m.SpeedPage))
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

export default function App() {
  const [mode, setMode] = useState<'editor' | 'collage' | 'batch' | 'fix'>('editor')
  /** Every photo starts with the few tools most people need */
  const [allTools, setAllTools] = useState<boolean>(false)
  const [filesToFix, setFilesToFix] = useState<File[]>([])
  const showSpeed = useHash() === '#speed'
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [opening, setOpening] = useState<boolean>(false)
  const [openMessage, setOpenMessage] = useState<OpenPhotoMessage | null>(null)
  const [showShareModal, setShowShareModal] = useState<boolean>(false)
  const [showBeforeAfter, setShowBeforeAfter] = useState<boolean>(false)
  const [showExportDialog, setShowExportDialog] = useState<boolean>(false)
  const [showCompare, setShowCompare] = useState<boolean>(false)
  const [showShortcutsOverlay, setShowShortcutsOverlay] = useState<boolean>(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const editorRef = useRef<EditorCanvasHandle | null>(null)
  const viewportRef = useRef<{ w: number; h: number }>({ w: 1000, h: 700 })
  const renderFull = useCallback(async (options?: RenderOptions) => {
    if (!editorRef.current) throw new Error('The editor is still loading')
    return editorRef.current.renderFull(options)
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
  const frameOriginal = useCallback(async (size?: number) => {
    const src = originalImageSrc ?? imageSrc
    if (!editorRef.current || !src) throw new Error('The editor is still loading')
    return editorRef.current.frameLikePreview(src, size)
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
  const photoVersion = useMemo(() => ({ imageSrc, editState, faceKeypoints }), [imageSrc, editState, faceKeypoints])
  const faceToolsRecovery = useFaceToolsRecovery()
  const [shownSrc, setShownSrc] = useState<string | null>(null)
  const isPhotoShown = shownSrc === imageSrc
  const [showTour, setShowTour] = useState<boolean>(false)

  useBusyAnnouncement(beautyProcessing)

  const showAllTools = useCallback((): void => {
    setAllTools(true)
    try {
      if (!localStorage.getItem('photosai-tour-completed')) setTimeout(() => setShowTour(true), 600)
    } catch { /* storage unavailable */ }
  }, [])

  const handleTourComplete = useCallback(() => setShowTour(false), [])

  const makeThumbnail = useCallback(() => photoThumbnail(canvasRef.current), [])
  const { saveState, saveChecked, savedProjects, openSaved, discardSaved, clear, flush, reload } = useProjectSave(imageSrc, originalImageSrc, editState, makeThumbnail)

  useEffect(() => aiJobs.setPhoto(imageSrc), [imageSrc])

  const hasPhoto = imageSrc !== null
  // So that the first photo is fixed without waiting for a download
  useEffect(() => (hasPhoto ? undefined : whenIdle(FixPhotos.preload)), [hasPhoto])

  // Saving the photo must also work if the connection drops later
  useEffect(() => {
    if (!hasPhoto) return
    return whenIdle(() => {
      // Safari never downloads a part again once it has failed, until the page is reloaded
      if (!navigator.onLine) return
      EditorSidebar.preload()
      MobileBottomTray.preload()
      ExportDialog.preload()
      ShareModal.preload()
    })
  }, [hasPhoto])

  useEffect(() => {
    if (!imageSrc) {
      setFaceKeypoints(null)
      return
    }
    // Looking for faces blocks the page for a moment, so the photo goes first
    if (!isPhotoShown) return
    let stale = false
    const img = new Image()
    img.onload = () => {
      import('./utils/beautyPipeline').then(m => {
        // Don't keep the last photo's face. No face in this photo is not the same as not knowing yet.
        m.detectAndCacheKeypoints(img).then((kp) => kp ?? [], () => null).then(kp => {
          if (!stale) setFaceKeypoints(kp)
        })
      })
    }
    // Time for the browser to put the photo on the screen
    const timer = setTimeout(() => {
      loadFaceMesh().catch(() => undefined)
      img.src = imageSrc
    }, 50)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [imageSrc, isPhotoShown, faceToolsRecovery])

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallPrompt(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const handleInstall = async (): Promise<void> => {
    if (!installPrompt) return
    installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  useEffect(() => {
    const toggleTool = (tool: NonNullable<EditState['drawingMode']>, clears: Partial<EditState> = {}): void => {
      // Its settings are there
      setAllTools(true)
      applyChange((s: EditState) => ({ ...s, drawingMode: s.drawingMode === tool ? null : tool, ...clears }))
    }
    const resizeBrush = (by: number): void =>
      applyChange((s: EditState) => changeToolSize(s, by))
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
    applyChange(analyzeAndEnhance(unedited))
    announce('Photo enhanced')
  }

  const openHasEdits = !!imageSrc && !!originalImageSrc && isEdited({ imageSrc, originalImageSrc, editState })

  /** Every way to start with another photo goes through here. Projects of closed tabs keep their own save. */
  const openNewPhoto = (src: string): boolean => {
    if (openHasEdits && !window.confirm('Open this photo? Your edits to the current one will be lost.')) return false
    openImage(src)
    return true
  }

  const handleFile = async (file: File): Promise<void> => {
    if (opening) return
    setOpening(true)
    setOpenMessage(null)
    try {
      const { blob, note } = await openPhoto(file)
      const src = await toDataUrl(blob)
      setOpening(false)
      if (!openNewPhoto(src)) return
      if (note) setOpenMessage({ kind: 'note', text: note })
    } catch (err: unknown) {
      setOpening(false)
      setOpenMessage({ kind: 'error', text: err instanceof Error ? err.message : 'This photo could not be opened.' })
    }
  }

  const dialogOpen = showShareModal || showBeforeAfter || showExportDialog || showCompare || showShortcutsOverlay || showTour
  const startFixing = (files: File[]): void => {
    setOpenMessage(null)
    setFilesToFix(files)
    setMode('fix')
  }
  const takeFiles = (files: File[]): void => {
    if (imageSrc) void handleFile(files[0])
    else startFixing(files)
  }
  const dragging = useIncomingPhotos(mode === 'editor' && !dialogOpen && !(showSpeed && !imageSrc) ? takeFiles : null)
  const openPhotoStatus = <OpenPhotoStatus dragging={dragging} loading={opening} message={openMessage} onDismiss={() => setOpenMessage(null)} />

  const handleNewImage = (): void => {
    if (openHasEdits && !window.confirm('Close this photo? Your edits will be lost.')) return
    setOpenMessage(null)
    openImage(null)
    setAllTools(false)
    clear()
    // Remembered faces are filed under the photo's data, which would stay in memory
    import('./utils/beautyPipeline').then((m) => m.invalidateFaceCache()).catch(() => undefined)
  }

  const handleRestore = async (id: string): Promise<void> => {
    const project = await openSaved(id)
    if (!project) {
      setOpenMessage({ kind: 'error', text: 'This project could not be opened. It may have been deleted in another tab.' })
      return
    }
    setOpenMessage(null)
    openImage(project.imageSrc, project.originalImageSrc, project.editState)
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

  const handleUpdate = async (): Promise<void> => {
    if (getPhotoWork() && !window.confirm('A tool is still working on your photo. Reload and lose its result?')) return
    if (!await flush() && !window.confirm('Your latest changes could not be saved. Reload anyway and lose them?')) return
    reload()
  }

  if (mode === 'collage') {
    return (
      <ErrorBoundary onClose={() => setMode('editor')}>
      <Suspense fallback={<EditorFallback />}>
        <CollageBuilder
          onComplete={(dataUrl: string) => {
            if (openNewPhoto(dataUrl)) setMode('editor')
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

  if (mode === 'fix') {
    return (
      <ErrorBoundary onClose={() => setMode('editor')}>
      <Suspense fallback={<EditorFallback />}>
        <FixPhotos
          files={filesToFix}
          onOpenEditor={(photo) => {
            openImage(photo.imageSrc, photo.original, photo.edits)
            setMode('editor')
          }}
          onBack={() => setMode('editor')}
        />
      </Suspense>
      </ErrorBoundary>
    )
  }

  if (!imageSrc && showSpeed) {
    return (
      <ErrorBoundary onClose={() => { window.location.hash = '' }}>
      <Suspense fallback={<EditorFallback />}>
        <SpeedPage />
      </Suspense>
      </ErrorBoundary>
    )
  }

  if (!imageSrc) {
    return (
      <main className={`min-h-dvh flex flex-col items-center justify-center px-6 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] ${saveChecked ? '' : 'invisible'}`}>
        {openPhotoStatus}
        <UpdateNotice onUpdate={handleUpdate} className="fixed top-0 inset-x-0 z-50" />
        <h1 className="text-4xl font-bold tracking-tight mb-1">
          <span className="text-indigo-400">Photos</span><span className="text-zinc-200">AI</span>
        </h1>
        <p className="text-zinc-500 text-sm mb-8">Fix dark, grainy and dull photos in one tap</p>
        <SavedProjects projects={savedProjects} onRestore={(id) => void handleRestore(id)} onDiscard={discardSaved} />
        <div className="w-full max-w-md">
          <ImageUpload onFiles={startFixing} loading={opening} />
          {installPrompt && (
            <button
              onClick={handleInstall}
              className="mt-4 px-4 py-2 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-400 border border-indigo-500/30 rounded-lg text-sm transition-colors w-full"
            >
              Install App for Offline Use
            </button>
          )}
          <label className="has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-300 has-[:focus-visible]:outline-offset-2 relative block text-center w-full mt-4 px-4 py-3 bg-zinc-800 border border-zinc-700 hover:border-indigo-500/50 rounded-xl text-zinc-300 hover:text-indigo-400 transition-colors cursor-pointer">
            Filters, Light and Crop
            <span className="block mt-0.5 text-xs text-zinc-400">Includes a close match to the iPhone Vivid filters</span>
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={opening}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void handleFile(file)
              }}
            />
          </label>
          <button
            onClick={() => setMode('collage')}
            className="w-full mt-2 px-4 py-3 bg-zinc-800 border border-zinc-700 hover:border-indigo-500/50 rounded-xl text-zinc-300 hover:text-indigo-400 transition-colors"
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
        <p className="mt-8 text-xs text-zinc-400">
          <a href="#speed" className="underline underline-offset-2 hover:text-zinc-200">How fast is it on your device?</a>
        </p>
        <SourceLinks className="mt-2 text-center" />
      </main>
    )
  }

  const addTextOverlay = (): void =>
    applyChange((s: EditState) => ({
      ...s,
      textOverlays: [...(s.textOverlays || []), newTextOverlay(s.textOverlays || [])],
    }))

  const simpleTools = {
    editState,
    applyChange,
    applySliderChange,
    applyNestedSliderChange,
    beautyProcessing,
    faceKeypoints,
    onAddText: addTextOverlay,
    imageSrc,
    onImageReplace: replaceImage,
    canvasRef,
    getUnedited,
    onApplyChange: applyChange,
    onEditSelection: editSelection,
    onAutoEnhance: () => void handleAutoEnhance(),
    onMoreTools: showAllTools,
  }

  return (
    <div className="h-dvh flex flex-col overflow-hidden safe-area-top safe-area-x">
      <UpdateNotice onUpdate={handleUpdate} />
      {allTools && <button
        type="button"
        onClick={focusSectionLinks}
        className="sr-only lg:focus:not-sr-only lg:focus:absolute lg:focus:z-[60] lg:focus:top-2 lg:focus:left-2 max-lg:hidden px-3 py-1.5 text-xs font-medium bg-indigo-500 text-white rounded-lg"
      >
        Skip to editing tools
      </button>}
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
        allTools={allTools}
        onSimpleTools={() => {
          setAllTools(false)
          if (editState.drawingMode) applyChange({ drawingMode: null, healSource: null, selectionMask: null, selectionSize: null })
        }}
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
            onShown={setShownSrc}
          />

          {/* Desktop sidebar */}
          <div className="hidden lg:flex flex-shrink-0 min-h-0 max-h-full">
            {/* The photo stays while the tools load, and keeps its size: text on it is measured in preview pixels */}
            <Suspense fallback={<div className="w-80" />}>
              {allTools ? <EditorSidebar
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
                onImageReplace={replaceImage}
                canvasRef={canvasRef}
                getUnedited={getUnedited}
                onApplyChange={applyChange}
                onEditSelection={editSelection}
              /> : <SimpleTools {...simpleTools} />}
            </Suspense>
          </div>

          {/* Mobile bottom tray */}
          <Suspense fallback={null}>
            {allTools ? <MobileBottomTray
              editState={editState}
              applyChange={applyChange}
              applySliderChange={applySliderChange}
              applyNestedSliderChange={applyNestedSliderChange}
              beautyProcessing={beautyProcessing}
              faceKeypoints={faceKeypoints}
              onAddText={addTextOverlay}
              imageSrc={imageSrc}
              onImageReplace={replaceImage}
              canvasRef={canvasRef}
              getUnedited={getUnedited}
              onApplyChange={applyChange}
              onEditSelection={editSelection}
            /> : <SimpleTools {...simpleTools} compact />}
          </Suspense>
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
            photoVersion={photoVersion}
            onClose={() => setShowShareModal(false)}
            onBeforeAfter={() => { setShowShareModal(false); setShowBeforeAfter(true) }}
            onSave={() => { setShowShareModal(false); setShowExportDialog(true) }}
          />
        )}
        {showBeforeAfter && originalImageSrc && (
          <BeforeAfterCard
            getOriginal={frameOriginal}
            renderFull={renderFull}
            photoVersion={photoVersion}
            onClose={() => setShowBeforeAfter(false)}
          />
        )}
        {showExportDialog && (
          <ExportDialog
            renderFull={renderFull}
            photoVersion={photoVersion}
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
