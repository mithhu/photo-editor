import { HSLPanel } from './HSLPanel'
import { ColorWheelPanel } from './ColorWheelPanel'
import { SplitTonePanel } from './SplitTonePanel'
import { CurvesPanel } from './CurvesPanel'
import { MaskPanel } from './MaskPanel'
import { LayerPanel } from './LayerPanel'
import { StickerPanel } from './StickerPanel'
import { AIToolsPanel } from './AIToolsPanel'
import { TemplatePanel } from './TemplatePanel'
import { ImageInfoPanel } from './ImageInfoPanel'
import { HistogramPanel } from './HistogramPanel'
import { GradientMapPanel } from './GradientMapPanel'
import { ChannelMixerPanel } from './ChannelMixerPanel'
import { BeautyPanel } from './BeautyPanel'
import { FunAIPanel } from './FunAIPanel'
import { EffectsPanel } from './EffectsPanel'
import { PhotoScorePanel } from './PhotoScorePanel'
import { FaceStickersPanel } from './FaceStickersPanel'
import { MoodQuotesPanel } from './MoodQuotesPanel'
import { ColorSplashPanel } from './ColorSplashPanel'
import { SidebarSections, type SidebarSection } from './SidebarSections'
import { MirrorEffectPanel } from './MirrorEffectPanel'
import { DateStampPanel } from './DateStampPanel'
import { CropPanel } from './panels/CropPanel'
import { DrawPanel } from './panels/DrawPanel'
import { EffectSliders } from './panels/EffectSliders'
import { FilmPanel } from './panels/FilmPanel'
import { FilterPanel } from './panels/FilterPanel'
import { FramesPanel } from './panels/FramesPanel'
import { GrainPanel } from './panels/GrainPanel'
import { HistoryList } from './panels/HistoryList'
import { LightLeakPanel } from './panels/LightLeakPanel'
import { LutPanel } from './panels/LutPanel'
import { PanelCard } from './panels/PanelCard'
import { ResizePanel } from './panels/ResizePanel'
import { RotatePanel } from './panels/RotatePanel'
import { SelectiveColorPanel } from './panels/SelectiveColorPanel'
import { ShapeButtons } from './panels/ShapeButtons'
import { ShapeList } from './panels/ShapeList'
import { TextList } from './panels/TextList'
import { TiltShiftPanel } from './panels/TiltShiftPanel'
import { TonePanel } from './panels/TonePanel'
import { TransformPanel } from './panels/TransformPanel'
import { getFeaturePanelProps } from './panels/featurePanelProps'
import { actionClass } from './panels/panelUtils'
import { ADJUSTMENT_DEFAULTS } from './panels/resetAdjustments'
import { usePanelState } from './panels/usePanelState'
import type { EditorPanelsProps } from './panels/types'

export interface EditorSidebarProps extends EditorPanelsProps {
  historyIndex: number
  historyLength: number
}

/** Desktop right-hand column: every panel, in sections that open and close */
export function EditorSidebar(props: EditorSidebarProps) {
  const { applyChange, applySliderChange, applyNestedSliderChange, onAddText, imageSrc, canvasRef, onEditSelection, historyIndex, historyLength } = props
  const state = usePanelState(imageSrc, props.getUnedited, props.onApplyChange)
  const features = getFeaturePanelProps(props)
  const { selectionMask, ...editState } = props.editState
  const edit = { editState, applyChange, applySliderChange, applyNestedSliderChange }

  const sections: SidebarSection[] = [
    {
      id: 'ai',
      label: 'AI tools',
      tour: 'ai',
      startsOpen: true,
      content: <AIToolsPanel {...features.aiTools} />,
    },
    {
      id: 'light',
      label: 'Light',
      startsOpen: true,
      content: (
        <>
          <PanelCard title="Adjustments">
            <TonePanel {...edit} exposure={state.exposure} />
            <TiltShiftPanel {...edit} />
            <GrainPanel {...edit} />
            <SelectiveColorPanel {...edit} />
            <LightLeakPanel {...edit} />
            <button onClick={() => applyChange(ADJUSTMENT_DEFAULTS)} className={`mt-4 w-full ${actionClass()}`}>
              Reset Adjustments
            </button>
          </PanelCard>
          <CurvesPanel {...features.curves} />
          <MaskPanel {...features.masks} />
        </>
      ),
    },
    {
      id: 'crop',
      label: 'Crop',
      startsOpen: true,
      content: (
        <>
          <PanelCard title="Crop">
            <CropPanel {...edit} portraitCrop={state.portraitCrop} hasImage={!!imageSrc} />
          </PanelCard>
          <PanelCard title="Rotate">
            <RotatePanel {...edit} />
          </PanelCard>
          <PanelCard title="Transform">
            <TransformPanel {...edit} />
          </PanelCard>
          <PanelCard title="Resize">
            <ResizePanel {...edit} imageDims={state.imageDims} />
          </PanelCard>
        </>
      ),
    },
    {
      id: 'filters',
      label: 'Filters',
      tour: 'filters',
      startsOpen: true,
      content: (
        <>
          <PanelCard title="Filters" tour="filters">
            <FilterPanel
              {...edit}
              previews={state.filterPreviews.previews}
              previewsLoading={state.filterPreviews.loading}
              category={state.filterCategory}
              onCategoryChange={state.setFilterCategory}
            />
          </PanelCard>
          <PanelCard title="Film Emulation">
            <FilmPanel {...edit} category={state.filmCategory} onCategoryChange={state.setFilmCategory} />
          </PanelCard>
          <PanelCard title="LUT (Color Grading)">
            <LutPanel {...edit} lut={state.lut} />
          </PanelCard>
        </>
      ),
    },
    {
      id: 'face',
      label: 'Face',
      tour: 'beauty funai',
      content: (
        <>
          <PanelCard>
            <BeautyPanel {...features.beauty} />
          </PanelCard>
          <PanelCard>
            <FunAIPanel {...features.funAI} />
          </PanelCard>
          <PanelCard>
            <FaceStickersPanel {...features.faceStickers} />
          </PanelCard>
        </>
      ),
    },
    {
      id: 'color',
      label: 'Color',
      content: (
        <>
          <HSLPanel {...features.hsl} />
          <ColorWheelPanel {...features.colorWheel} />
          <SplitTonePanel {...features.splitTone} />
          <ChannelMixerPanel {...features.channelMixer} />
          <GradientMapPanel {...features.gradientMap} />
        </>
      ),
    },
    {
      id: 'effects',
      label: 'Effects',
      content: (
        <>
          <PanelCard>
            <EffectsPanel {...features.effects} />
          </PanelCard>
          <EffectSliders {...edit} />
          <PanelCard>
            <ColorSplashPanel {...features.colorSplash} />
          </PanelCard>
          <PanelCard>
            <MirrorEffectPanel {...features.mirrorEffect} />
          </PanelCard>
          <PanelCard title="Frames">
            <FramesPanel {...edit} />
          </PanelCard>
        </>
      ),
    },
    {
      id: 'text',
      label: 'Text',
      startsOpen: true,
      content: (
        <>
          <PanelCard title="Text">
            <button
              onClick={onAddText}
              className="w-full py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg transition-colors"
            >
              Add Text
            </button>
            <TextList {...edit} expandedId={state.expandedTextId} onExpandedChange={state.setExpandedTextId} />
          </PanelCard>
          <LayerPanel {...features.layers} />
          <PanelCard>
            <MoodQuotesPanel {...features.moodQuotes} />
          </PanelCard>
          <PanelCard>
            <DateStampPanel {...features.dateStamp} />
          </PanelCard>
        </>
      ),
    },
    {
      id: 'draw',
      label: 'Draw',
      startsOpen: true,
      content: (
        <PanelCard title="Drawing">
          <DrawPanel {...edit} selectionMask={selectionMask} onEditSelection={onEditSelection} />
        </PanelCard>
      ),
    },
    {
      id: 'shapes',
      label: 'Shapes',
      content: (
        <PanelCard title="Shapes">
          <ShapeButtons applyChange={applyChange} />
          <div className="mt-4">
            <StickerPanel {...features.stickers} />
          </div>
          <ShapeList {...edit} />
        </PanelCard>
      ),
    },
    {
      id: 'templates',
      label: 'Templates',
      content: <TemplatePanel {...features.templates} />,
    },
    {
      id: 'info',
      label: 'Info',
      content: (
        <>
          <PanelCard>
            <PhotoScorePanel {...features.photoScore} />
          </PanelCard>
          {historyLength > 0 && (
            <PanelCard title="History" titleGap="mb-3">
              <HistoryList index={historyIndex} length={historyLength} />
            </PanelCard>
          )}
          <HistogramPanel canvasRef={canvasRef} />
          <ImageInfoPanel imageSrc={imageSrc} />
        </>
      ),
    },
  ]

  return (
    <aside aria-label="Editing tools" className="touch-targets w-80 flex-shrink lg:min-h-0 flex flex-col">
      <h2 className="sr-only">Editing tools</h2>
      <SidebarSections sections={sections} />
    </aside>
  )
}
