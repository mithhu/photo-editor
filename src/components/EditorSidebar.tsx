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

/** Desktop right-hand column: every panel, one below the other */
export function EditorSidebar(props: EditorSidebarProps) {
  const { applyChange, applySliderChange, applyNestedSliderChange, onAddText, imageSrc, canvasRef, onEditSelection, historyIndex, historyLength } = props
  const state = usePanelState(imageSrc, props.getUnedited, props.onApplyChange)
  const features = getFeaturePanelProps(props)
  const { selectionMask, ...editState } = props.editState
  const edit = { editState, applyChange, applySliderChange, applyNestedSliderChange }

  return (
    <aside aria-label="Editing tools" className="touch-targets w-80 flex-shrink lg:min-h-0 flex flex-col gap-6 overflow-y-auto">
      <h2 className="sr-only">Editing tools</h2>
      <div>
        <AIToolsPanel {...features.aiTools} />
      </div>
      <PanelCard>
        <PhotoScorePanel {...features.photoScore} />
      </PanelCard>
      <PanelCard>
        <BeautyPanel {...features.beauty} />
      </PanelCard>
      <PanelCard>
        <FunAIPanel {...features.funAI} />
      </PanelCard>
      <PanelCard>
        <FaceStickersPanel {...features.faceStickers} />
      </PanelCard>
      <PanelCard>
        <MoodQuotesPanel {...features.moodQuotes} />
      </PanelCard>
      <PanelCard>
        <EffectsPanel {...features.effects} />
      </PanelCard>
      <PanelCard>
        <ColorSplashPanel {...features.colorSplash} />
      </PanelCard>
      <PanelCard>
        <MirrorEffectPanel {...features.mirrorEffect} />
      </PanelCard>
      <PanelCard>
        <DateStampPanel {...features.dateStamp} />
      </PanelCard>

      {/* Adjustments, curves, masks */}
      <div>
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
        <div className="mt-6">
          <CurvesPanel {...features.curves} />
        </div>
        <MaskPanel {...features.masks} />
      </div>

      {/* Color */}
      <div>
        <HSLPanel {...features.hsl} />
        <div className="mt-6">
          <ColorWheelPanel {...features.colorWheel} />
        </div>
        <div className="mt-6">
          <SplitTonePanel {...features.splitTone} />
        </div>
        <div className="mt-6">
          <ChannelMixerPanel {...features.channelMixer} />
        </div>
      </div>

      {/* Geometry */}
      <div>
        <PanelCard title="Crop">
          <CropPanel {...edit} portraitCrop={state.portraitCrop} hasImage={!!imageSrc} />
        </PanelCard>
        <PanelCard title="Rotate" className="mt-6">
          <RotatePanel {...edit} />
        </PanelCard>
        <PanelCard title="Transform" className="mt-6">
          <TransformPanel {...edit} />
        </PanelCard>
        <PanelCard title="Resize" className="mt-6">
          <ResizePanel {...edit} imageDims={state.imageDims} />
        </PanelCard>
      </div>

      <div>
        <PanelCard title="Frames">
          <FramesPanel {...edit} />
        </PanelCard>
      </div>

      {/* Drawing and shapes */}
      <div>
        <PanelCard title="Drawing">
          <DrawPanel {...edit} selectionMask={selectionMask} onEditSelection={onEditSelection} />
        </PanelCard>
        <PanelCard title="Shapes" className="mt-6">
          <ShapeButtons applyChange={applyChange} />
          <div className="mt-4">
            <StickerPanel {...features.stickers} />
          </div>
          <ShapeList {...edit} />
        </PanelCard>
      </div>

      {/* Text and layers */}
      <div>
        <PanelCard title="Text">
          <button
            onClick={onAddText}
            className="w-full py-2 bg-zinc-700 hover:bg-zinc-600 text-zinc-300 rounded-lg transition-colors"
          >
            Add Text
          </button>
          <TextList {...edit} expandedId={state.expandedTextId} onExpandedChange={state.setExpandedTextId} />
        </PanelCard>
        <div className="mt-6">
          <LayerPanel {...features.layers} />
        </div>
      </div>

      <div>
        <TemplatePanel {...features.templates} />
      </div>

      {/* Film, filters, effects, history */}
      <div>
        <PanelCard title="Film Emulation">
          <FilmPanel {...edit} category={state.filmCategory} onCategoryChange={state.setFilmCategory} />
        </PanelCard>
        <PanelCard title="Filters" tour="filters" className="mt-6">
          <FilterPanel
            {...edit}
            previews={state.filterPreviews.previews}
            previewsLoading={state.filterPreviews.loading}
            category={state.filterCategory}
            onCategoryChange={state.setFilterCategory}
          />
        </PanelCard>
        <PanelCard title="LUT (Color Grading)" className="mt-6">
          <LutPanel {...edit} lut={state.lut} />
        </PanelCard>
        <GradientMapPanel {...features.gradientMap} />
        <EffectSliders {...edit} />
        {historyLength > 0 && (
          <PanelCard title="History" titleGap="mb-3" className="mt-6">
            <HistoryList index={historyIndex} length={historyLength} />
          </PanelCard>
        )}
      </div>

      {/* Image details */}
      <div>
        <HistogramPanel canvasRef={canvasRef} />
        <div className="mt-4">
          <ImageInfoPanel imageSrc={imageSrc} />
        </div>
      </div>
    </aside>
  )
}
