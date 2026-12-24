import { useState, useCallback, useEffect, useRef } from 'react'
import type { RenderResult } from '../render/renderImage'
import { canvasToBlob, supportsNativeShare } from '../utils/shareUtils'
import { waitForPaint } from '../utils/usePrepared'
import { getPhotoWork } from '../state/photoWork'

interface EditorHeaderProps {
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  showCompare: boolean
  onToggleCompare: () => void
  onAutoEnhance: () => void
  onNewImage: () => void
  onDownload: () => void
  onShare?: () => void
  /** Every tool is shown, not only the simple ones */
  allTools: boolean
  onSimpleTools: () => void
  onBatch?: () => void
  onResetAll?: () => void
  onOpenShortcuts?: () => void
  renderFull: () => Promise<RenderResult>
}

function KeyboardIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="16" rx="2" ry="2" />
      <path d="M6 8h.001M10 8h.001M14 8h.001M18 8h.001M8 12h.001M12 12h.001M16 12h.001M7 16h10" />
    </svg>
  )
}

function ShareIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  )
}

export function EditorHeader({ onUndo, onRedo, canUndo, canRedo, showCompare, onToggleCompare, onAutoEnhance, onNewImage, onDownload, onShare, allTools, onSimpleTools, onBatch, onResetAll, onOpenShortcuts, renderFull }: EditorHeaderProps): React.JSX.Element {
  const [showMenu, setShowMenu] = useState<boolean>(false)
  const [sharing, setSharing] = useState<boolean>(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  const closeMenu = useCallback((): void => setShowMenu(false), [])

  /** Focus goes back to the button first: a dialog opened from the menu returns it there */
  const runFromMenu = (action?: () => void): void => {
    menuButtonRef.current?.focus()
    closeMenu()
    action?.()
  }

  useEffect(() => {
    if (!showMenu) return
    const handleClickOutside = (e: PointerEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) closeMenu()
    }
    const handleEscape = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      // Closes only the menu, not the drawing tool
      e.stopPropagation()
      menuButtonRef.current?.focus()
      closeMenu()
    }
    document.addEventListener('pointerdown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [showMenu, closeMenu])

  const handleNativeShare = useCallback(async (): Promise<void> => {
    // The share dialog can wait for work on the photo to finish
    if (!supportsNativeShare() || getPhotoWork()) {
      onShare?.()
      return
    }

    setSharing(true)
    try {
      await waitForPaint()
      const { canvas } = await renderFull()
      const file = new File([await canvasToBlob(canvas)], 'photosai-edit.png', { type: 'image/png' })
      await navigator.share({ files: [file], title: 'PhotosAI Edit' })
    } catch (err: unknown) {
      // A slow render can outlast the click's permission to share (NotAllowedError).
      // The share dialog prepares the photo first, so a new click there works. It
      // also explains any rendering problem and offers a retry.
      if (!(err instanceof Error && err.name === 'AbortError')) onShare?.()
    } finally {
      setSharing(false)
    }
  }, [renderFull, onShare])

  return (
    <header className="relative z-50 flex items-center justify-between px-3 py-1.5 lg:px-5 lg:py-2 border-b border-zinc-800/50 bg-zinc-950/80 backdrop-blur-md">
      {/* Left: Logo + Undo/Redo */}
      <div className="flex items-center gap-1 min-[360px]:gap-3">
        <h1 className="text-lg font-bold tracking-tight">
          <span className="text-indigo-400">Photos</span><span className="text-zinc-300">AI</span>
        </h1>

        <div className="flex items-center min-[360px]:gap-0.5 min-[360px]:ml-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (⌘Z)"
            className="p-1.5 pointer-coarse:p-3 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="currentColor"><path fillRule="evenodd" d="M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z" clipRule="evenodd" /></svg>
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (⌘⇧Z)"
            className="p-1.5 pointer-coarse:p-3 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <svg viewBox="0 0 20 20" className="w-4 h-4" fill="currentColor"><path fillRule="evenodd" d="M12.207 2.232a.75.75 0 00.025 1.06l4.146 3.958H6.375a5.375 5.375 0 000 10.75H9.25a.75.75 0 000-1.5H6.375a3.875 3.875 0 010-7.75h10.003l-4.146 3.957a.75.75 0 001.036 1.085l5.5-5.25a.75.75 0 000-1.085l-5.5-5.25a.75.75 0 00-1.06.025z" clipRule="evenodd" /></svg>
          </button>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1.5">
        {/* Desktop actions */}
        <div className="hidden lg:flex items-center gap-1.5 touch-targets">
          <button
            onClick={onToggleCompare}
            aria-pressed={showCompare}
            title="Compare original vs edited"
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${showCompare ? 'bg-indigo-500/20 text-indigo-400' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}`}
          >
            Compare
          </button>
          {allTools && (
            <button
              onClick={onAutoEnhance}
              className="px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors"
            >
              Enhance
            </button>
          )}
          <button
            onClick={onResetAll}
            className="px-3 py-1.5 text-xs font-medium text-zinc-500 hover:text-red-400 hover:bg-zinc-800 rounded-md transition-colors"
          >
            Reset
          </button>

          <div className="w-px h-5 bg-zinc-800 mx-1" />

          <button
            onClick={onNewImage}
            className="px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors"
          >
            New
          </button>
          {allTools && (
            <button
              onClick={onBatch}
              className="px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors"
            >
              Batch
            </button>
          )}
          <button
            onClick={handleNativeShare}
            disabled={sharing}
            className="px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors disabled:opacity-50"
          >
            {sharing ? 'Sharing...' : 'Share'}
          </button>

          {allTools && (
            <button
              onClick={onSimpleTools}
              className="px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors"
            >
              Fewer tools
            </button>
          )}
          <button
            onClick={onOpenShortcuts}
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
            className="p-1.5 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded-md transition-colors"
          >
            <KeyboardIcon />
          </button>

          <button
            data-tour="share"
            onClick={onDownload}
            className="ml-1 px-4 py-1.5 text-xs font-semibold bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg transition-colors shadow-sm shadow-indigo-500/20"
          >
            Export
          </button>
        </div>

        {/* Mobile: Share button + overflow menu */}
        <div className="lg:hidden flex items-center gap-0.5">
          <button
            data-tour="share"
            onClick={handleNativeShare}
            disabled={sharing}
            title="Share"
            aria-label={sharing ? 'Preparing your photo to share' : 'Share'}
            className="p-2 pointer-coarse:p-2.5 text-indigo-400 hover:text-indigo-300 hover:bg-zinc-800 rounded-md transition-colors disabled:opacity-50"
          >
            {sharing ? (
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" opacity="0.3" /><path d="M12 2a10 10 0 019.75 7.75" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            ) : (
              <ShareIcon />
            )}
          </button>
          <button
            onClick={onDownload}
            title="Export"
            aria-label="Export"
            className="p-2 pointer-coarse:p-2.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          </button>
          <div className="relative" ref={menuRef}>
            <button
              ref={menuButtonRef}
              onClick={() => setShowMenu(!showMenu)}
              aria-label="More actions"
              aria-expanded={showMenu}
              className="p-2 pointer-coarse:p-2.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-md transition-colors"
            >
              <svg viewBox="0 0 20 20" className="w-5 h-5" fill="currentColor"><circle cx="4" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="16" cy="10" r="1.5" /></svg>
            </button>
            {showMenu && (
              <div className="absolute right-0 top-full mt-1 bg-zinc-900 border border-zinc-800 rounded-xl shadow-xl z-50 py-1 min-w-[170px] backdrop-blur-xl">
                <button onClick={() => runFromMenu(onToggleCompare)} className={`w-full text-left px-4 py-2.5 text-sm hover:bg-zinc-800 ${showCompare ? 'text-indigo-400' : 'text-zinc-300'}`}>
                  {showCompare ? '✓ Compare' : 'Compare'}
                </button>
                {allTools && (
                  <button onClick={() => runFromMenu(onAutoEnhance)} className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800">
                    Enhance
                  </button>
                )}
                {allTools && (
                  <button onClick={() => runFromMenu(onSimpleTools)} className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800">
                    Fewer tools
                  </button>
                )}
                <button onClick={() => runFromMenu(onResetAll)} className="w-full text-left px-4 py-2.5 text-sm text-red-400 hover:bg-zinc-800">
                  Reset All
                </button>
                <div className="h-px bg-zinc-800 my-1" />
                <button onClick={() => runFromMenu(onNewImage)} className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800">
                  New Image
                </button>
                <button onClick={() => runFromMenu(onBatch)} className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-zinc-800">
                  Edit Multiple
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
