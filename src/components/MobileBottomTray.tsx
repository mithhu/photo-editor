import { useState, useRef, useEffect, useCallback, Suspense, type ReactNode } from 'react'
import { ErrorBoundary } from './ErrorBoundary'
import { ImageInfoPanel } from './ImageInfoPanel'
import { ChannelMixerQuickPanel } from './panels/ChannelMixerQuickPanel'
import { CropPanel } from './panels/CropPanel'
import { DrawPanel } from './panels/DrawPanel'
import { DuotoneQuickPanel } from './panels/DuotoneQuickPanel'
import { EffectSliders } from './panels/EffectSliders'
import { FilmPanel } from './panels/FilmPanel'
import { FilterPanel } from './panels/FilterPanel'
import { FramesPanel } from './panels/FramesPanel'
import { GrainPanel } from './panels/GrainPanel'
import { LightLeakPanel } from './panels/LightLeakPanel'
import { LutPanel } from './panels/LutPanel'
import { ResizePanel } from './panels/ResizePanel'
import { RotatePanel } from './panels/RotatePanel'
import { SelectiveColorPanel } from './panels/SelectiveColorPanel'
import { ShapeButtons } from './panels/ShapeButtons'
import { ShapeList } from './panels/ShapeList'
import { TextList } from './panels/TextList'
import { TiltShiftPanel } from './panels/TiltShiftPanel'
import { TonePanel } from './panels/TonePanel'
import { TransformPanel } from './panels/TransformPanel'
import { MORE_TABS, PRIMARY_TABS } from './panels/config'
import { getFeaturePanelProps } from './panels/featurePanelProps'
import { actionClass } from './panels/panelUtils'
import { COMPACT_ADJUSTMENT_DEFAULTS } from './panels/resetAdjustments'
import { usePanelState } from './panels/usePanelState'
import type { EditorPanelsProps } from './panels/types'
import { useKeepPhotoInView } from '../hooks/useKeepPhotoInView'
import { useKeyboardInset } from '../hooks/useKeyboardInset'
import { lazyPart } from '../utils/lazyPart'

const HSLPanel = lazyPart(() => import('./HSLPanel').then((m) => m.HSLPanel))
const CurvesPanel = lazyPart(() => import('./CurvesPanel').then((m) => m.CurvesPanel))
const ColorWheelPanel = lazyPart(() => import('./ColorWheelPanel').then((m) => m.ColorWheelPanel))
const SplitTonePanel = lazyPart(() => import('./SplitTonePanel').then((m) => m.SplitTonePanel))
const MaskPanel = lazyPart(() => import('./MaskPanel').then((m) => m.MaskPanel))
const AIToolsPanel = lazyPart(() => import('./AIToolsPanel').then((m) => m.AIToolsPanel))
const TemplatePanel = lazyPart(() => import('./TemplatePanel').then((m) => m.TemplatePanel))
const StickerPanel = lazyPart(() => import('./StickerPanel').then((m) => m.StickerPanel))
const LayerPanel = lazyPart(() => import('./LayerPanel').then((m) => m.LayerPanel))
const BeautyPanel = lazyPart(() => import('./BeautyPanel').then((m) => m.BeautyPanel))
const FunAIPanel = lazyPart(() => import('./FunAIPanel').then((m) => m.FunAIPanel))
const EffectsPanel = lazyPart(() => import('./EffectsPanel').then((m) => m.EffectsPanel))
const PhotoScorePanel = lazyPart(() => import('./PhotoScorePanel').then((m) => m.PhotoScorePanel))
const FaceStickersPanel = lazyPart(() => import('./FaceStickersPanel').then((m) => m.FaceStickersPanel))
const MoodQuotesPanel = lazyPart(() => import('./MoodQuotesPanel').then((m) => m.MoodQuotesPanel))
const ColorSplashPanel = lazyPart(() => import('./ColorSplashPanel').then((m) => m.ColorSplashPanel))
const MirrorEffectPanel = lazyPart(() => import('./MirrorEffectPanel').then((m) => m.MirrorEffectPanel))
const DateStampPanel = lazyPart(() => import('./DateStampPanel').then((m) => m.DateStampPanel))

export type MobileBottomTrayProps = EditorPanelsProps

const GROUP_TITLE = 'text-[10px] font-medium text-zinc-500 uppercase tracking-wider'

function PanelLoader() {
  return <div className="flex items-center justify-center py-4 text-zinc-500 text-xs">Loading...</div>
}

function TrayGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className={`${GROUP_TITLE} mb-1.5`}>{title}</h3>
      {children}
    </div>
  )
}

/** Mobile tab bar with a slide-up sheet showing one panel at a time */
export function MobileBottomTray(props: MobileBottomTrayProps) {
  const { applyChange, applySliderChange, applyNestedSliderChange, onAddText, imageSrc, canvasRef, onEditSelection } = props
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [subPanel, setSubPanel] = useState<string | null>(null)
  const [showMore, setShowMore] = useState<boolean>(false)
  const moreRef = useRef<HTMLDivElement | null>(null)
  const sheetRef = useRef<HTMLDivElement | null>(null)
  /** Bottom bar button pressed last; focus returns there when the sheet closes */
  const tabButtonRef = useRef<HTMLButtonElement | null>(null)
  const keyboardInset = useKeyboardInset()
  useKeepPhotoInView(sheetRef, activeCategory !== null, canvasRef)
  const state = usePanelState(imageSrc, props.getUnedited, props.onApplyChange)
  const features = getFeaturePanelProps(props)
  const { selectionMask, ...editState } = props.editState
  const edit = { editState, applyChange, applySliderChange, applyNestedSliderChange, compact: true }

  const toggleCategory = useCallback((id: string) => {
    setShowMore(false)
    setActiveCategory((prev) => {
      if (prev === id) return null
      setSubPanel(null)
      return id
    })
  }, [])

  const isMoreTabActive = MORE_TABS.some((t) => t.id === activeCategory)
  const activeLabel = [...PRIMARY_TABS, ...MORE_TABS].find((t) => t.id === activeCategory)?.label

  const closeSheet = useCallback(() => {
    setActiveCategory(null)
    setSubPanel(null)
    setShowMore(false)
    tabButtonRef.current?.focus()
  }, [])

  // Screen reader and keyboard users land in the panel they just opened
  useEffect(() => {
    if (activeCategory) sheetRef.current?.focus({ preventScroll: true })
    sheetRef.current?.scrollTo(0, 0)
  }, [activeCategory, subPanel])

  useEffect(() => {
    const field = document.activeElement
    if (keyboardInset > 0 && field && sheetRef.current?.contains(field)) field.scrollIntoView({ block: 'center' })
  }, [keyboardInset])

  useEffect(() => {
    if (!activeCategory && !showMore) return
    const handleBack = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSheet()
    }
    window.addEventListener('keydown', handleBack)
    return () => window.removeEventListener('keydown', handleBack)
  }, [activeCategory, showMore, closeSheet])

  useEffect(() => {
    if (!showMore) return
    const handleOutsideClick = (e: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setShowMore(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    return () => document.removeEventListener('pointerdown', handleOutsideClick)
  }, [showMore])

  const renderPanel = (): ReactNode => {
    switch (activeCategory) {
      case 'adjust':
        if (subPanel === 'curves') return <CurvesPanel {...features.curves} />
        if (subPanel === 'masks') return <MaskPanel {...features.masks} />
        return (
          <div className="space-y-3 px-1">
            <TonePanel {...edit} exposure={state.exposure} />
            <TiltShiftPanel {...edit} />
            <GrainPanel {...edit} />
            <SelectiveColorPanel {...edit} />
            <DuotoneQuickPanel {...edit} />
            <LightLeakPanel {...edit} />
            <EffectSliders {...edit} />
            <ChannelMixerQuickPanel {...edit} />
            <div className="flex gap-2 pt-2">
              <button onClick={() => setSubPanel('curves')} className={`flex-1 ${actionClass(true)}`}>Curves</button>
              <button onClick={() => setSubPanel('masks')} className={`flex-1 ${actionClass(true)}`}>Masks</button>
              <button onClick={() => applyChange(COMPACT_ADJUSTMENT_DEFAULTS)} className={`flex-1 ${actionClass(true)}`}>Reset</button>
            </div>
          </div>
        )

      case 'filters':
        return (
          <div className="space-y-3 px-1">
            <TrayGroup title="Film Emulation">
              <FilmPanel {...edit} category={state.filmCategory} onCategoryChange={state.setFilmCategory} />
            </TrayGroup>
            <TrayGroup title="Filters">
              <FilterPanel
                {...edit}
                previews={state.filterPreviews.previews}
                previewsLoading={state.filterPreviews.loading}
                category={state.filterCategory}
                onCategoryChange={state.setFilterCategory}
              />
            </TrayGroup>
            <TrayGroup title="LUT">
              <LutPanel {...edit} lut={state.lut} />
            </TrayGroup>
          </div>
        )

      case 'resize':
        return (
          <div className="px-1">
            <ResizePanel {...edit} imageDims={state.imageDims} />
          </div>
        )

      case 'crop':
        if (subPanel === 'transform') {
          return (
            <div className="px-1 space-y-3">
              <h3 className={GROUP_TITLE}>Transform</h3>
              <TransformPanel {...edit} />
            </div>
          )
        }
        return (
          <div className="px-1">
            <CropPanel {...edit} portraitCrop={state.portraitCrop} hasImage={!!imageSrc}>
              <RotatePanel {...edit} />
              <button onClick={() => setSubPanel('transform')} className={`mt-2 w-full ${actionClass(true)}`}>
                Transform / Perspective
              </button>
            </CropPanel>
          </div>
        )

      case 'frames':
        return (
          <div className="px-1">
            <FramesPanel {...edit} />
          </div>
        )

      case 'color':
        return (
          <div className="space-y-4 px-1">
            <HSLPanel {...features.hsl} />
            <ColorWheelPanel {...features.colorWheel} />
            <SplitTonePanel {...features.splitTone} />
          </div>
        )

      case 'draw':
        return (
          <div className="space-y-3 px-1">
            <DrawPanel {...edit} selectionMask={selectionMask} onEditSelection={onEditSelection} />
            <div>
              <h3 className={`${GROUP_TITLE} mb-1.5 mt-2`}>Quick Shapes</h3>
              <ShapeButtons applyChange={applyChange} compact />
            </div>
            <ShapeList {...edit} />
          </div>
        )

      case 'layers':
        if (subPanel === 'stickers') return <StickerPanel {...features.stickers} />
        return (
          <div className="space-y-3 px-1">
            <div className="flex gap-2">
              <button
                onClick={onAddText}
                className="flex-1 py-2 text-sm bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg"
              >
                + Add Text
              </button>
              <button
                onClick={() => setSubPanel('stickers')}
                className="flex-1 py-2 text-sm bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg"
              >
                <span aria-hidden>📎</span> Stickers
              </button>
            </div>
            <Suspense fallback={<PanelLoader />}>
              <LayerPanel {...features.layers} />
            </Suspense>
            <TextList {...edit} expandedId={state.expandedTextId} onExpandedChange={state.setExpandedTextId} />
            <ShapeList {...edit} />
          </div>
        )

      case 'templates':
        return (
          <>
            <TemplatePanel {...features.templates} />
            <div className="mt-4">
              <ImageInfoPanel imageSrc={imageSrc} />
            </div>
          </>
        )

      case 'beauty':
        return <BeautyPanel {...features.beauty} />
      case 'funai':
        return <FunAIPanel {...features.funAI} />
      case 'stickers':
        return <FaceStickersPanel {...features.faceStickers} />
      case 'effects':
        return <EffectsPanel {...features.effects} />
      case 'ai':
        return <AIToolsPanel {...features.aiTools} />
      case 'score':
        return <PhotoScorePanel {...features.photoScore} />
      case 'quotes':
        return <MoodQuotesPanel {...features.moodQuotes} />
      case 'splash':
        return <ColorSplashPanel {...features.colorSplash} />
      case 'mirror':
        return <MirrorEffectPanel {...features.mirrorEffect} />
      case 'datestamp':
        return <DateStampPanel {...features.dateStamp} />
      default:
        return null
    }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none lg:hidden touch-targets" style={{ bottom: keyboardInset }}>
      {/* Slide-up panel */}
      {activeCategory && (
        <div
          ref={sheetRef}
          role="region"
          aria-label={activeLabel}
          tabIndex={-1}
          className={`${showMore ? 'landscape:hidden ' : ''}safe-area-x outline-none pointer-events-auto bg-zinc-900/90 backdrop-blur-xl border-t border-zinc-700/50 rounded-t-2xl max-h-[38vh] overflow-y-auto overscroll-contain`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <div className="sticky top-0 z-10 bg-zinc-900/90 backdrop-blur-xl px-4 pt-2 pb-1.5 pointer-coarse:py-0 flex items-center justify-between border-b border-zinc-800/50">
            {subPanel ? (
              <button onClick={() => setSubPanel(null)} className="text-xs text-indigo-400 pointer-coarse:-ml-3 pointer-coarse:px-3"><span aria-hidden>←</span> Back</button>
            ) : (
              <h2 className="text-xs font-medium text-zinc-300">{activeLabel}</h2>
            )}
            <button onClick={closeSheet} className="text-xs text-zinc-300 pointer-coarse:-mr-3 pointer-coarse:px-3">Done</button>
          </div>
          <div className="px-3 py-2">
            <ErrorBoundary onClose={closeSheet}>
              <Suspense fallback={<PanelLoader />}>{renderPanel()}</Suspense>
            </ErrorBoundary>
          </div>
        </div>
      )}

      {/* More overflow grid */}
      {showMore && (
        <div
          ref={moreRef}
          role="region"
          aria-label="More tools"
          className="safe-area-x pointer-events-auto max-h-[calc(100dvh-6rem)] overflow-y-auto bg-zinc-900/90 backdrop-blur-xl border-t border-zinc-700/50 rounded-t-2xl px-4 pt-3 pb-2"
        >
          <div className="grid grid-cols-3 landscape:grid-cols-6 gap-2">
            {MORE_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => toggleCategory(tab.id)}
                aria-pressed={activeCategory === tab.id}
                className={`flex flex-col items-center gap-1 py-2.5 rounded-xl transition-colors ${
                  activeCategory === tab.id
                    ? 'bg-indigo-500/15 text-indigo-400'
                    : 'text-zinc-400 active:bg-zinc-800 hover:bg-zinc-800/50'
                }`}
              >
                <span className="text-xl leading-none" aria-hidden>{tab.icon}</span>
                <span className="text-[11px] leading-tight">{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Primary tab bar */}
      <nav
        aria-label="Editing tools"
        hidden={keyboardInset > 0}
        onClick={(e) => { tabButtonRef.current = (e.target as HTMLElement).closest('button') }}
        className="pointer-events-auto bg-zinc-900/90 backdrop-blur-xl border-t border-zinc-700/50 safe-area-bottom safe-area-x"
      >
        <div className="flex justify-around px-1 py-2">
          {PRIMARY_TABS.map((cat) => (
            <button
              key={cat.id}
              data-tour={cat.id}
              onClick={() => toggleCategory(cat.id)}
              aria-expanded={activeCategory === cat.id}
              className={`flex flex-col items-center gap-0.5 px-0.5 py-1 rounded-lg transition-colors flex-1 min-w-0 max-w-[48px] ${
                activeCategory === cat.id
                  ? 'text-indigo-400'
                  : 'text-zinc-400 active:text-zinc-200'
              }`}
            >
              <span className="text-lg leading-none" aria-hidden>{cat.icon}</span>
              <span className="text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tight leading-tight">{cat.label}</span>
            </button>
          ))}
          <button
            onClick={() => setShowMore((v) => !v)}
            aria-expanded={showMore}
            className={`flex flex-col items-center gap-0.5 px-0.5 py-1 rounded-lg transition-colors flex-1 min-w-0 max-w-[48px] ${
              showMore || isMoreTabActive
                ? 'text-indigo-400'
                : 'text-zinc-400 active:text-zinc-200'
            }`}
          >
            <span className="text-lg leading-none" aria-hidden>⋯</span>
            <span className="text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tight leading-tight">More</span>
          </button>
        </div>
      </nav>
    </div>
  )
}
