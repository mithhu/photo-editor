import type { ComponentProps } from 'react'
import type { ColorGradeZone, EditState, HSLChannel, SplitTone } from '../../types'
import type { Mask } from '../MaskPanel'
import type { StickerPanel } from '../StickerPanel'
import type { EditorPanelsProps } from './types'

type NewSticker = Parameters<NonNullable<ComponentProps<typeof StickerPanel>['onAddSticker']>>[0]
type LayerType = 'text' | 'shape'

const LAYER_KEYS = { text: 'textOverlays', shape: 'shapeOverlays' } as const

/**
 * Props for the standalone feature panels. Kept apart from the panels themselves
 * because the desktop sidebar imports those directly while the mobile tray lazy-loads them.
 *
 * Several of these panels have a single callback for both sliders and buttons, so
 * the choice between one undo step per change or per burst is made here.
 */
export function getFeaturePanelProps({
  editState,
  applyChange,
  applyNestedSliderChange,
  beautyProcessing,
  faceKeypoints,
  imageSrc,
  onImageReplace,
  canvasRef,
  getUnedited,
  onApplyChange,
}: EditorPanelsProps) {
  const faceStickers = editState.faceStickers ?? []
  const masks = (editState.masks || []) as Mask[]
  const stateWithoutMask: EditState = { ...editState, selectionMask: null }
  const updates = { onUpdate: applyChange, onSliderUpdate: applyNestedSliderChange }

  return {
    aiTools: { imageSrc, retouch: editState.retouch, onImageReplace, getUnedited, onApplyChange },
    photoScore: { canvasRef },
    beauty: {
      beauty: editState.beauty,
      faceReshape: editState.faceReshape,
      makeup: editState.makeup,
      beautyProcessing,
      faceKeypoints,
      ...updates,
    },
    funAI: {
      emotion: editState.emotion,
      ageTransform: editState.ageTransform,
      processing: beautyProcessing,
      faceKeypoints,
      ...updates,
    },
    faceStickers: {
      faceStickers,
      faceKeypoints,
      // Same number of stickers means one is being resized or turned with a slider
      onUpdate: (changes: Partial<EditState>) =>
        changes.faceStickers?.length === faceStickers.length ? applyNestedSliderChange(changes) : applyChange(changes),
    },
    moodQuotes: { canvasRef, faceKeypoints, textOverlays: editState.textOverlays ?? [], onUpdate: applyChange },
    effects: { effectOverlay: editState.effectOverlay, ...updates },
    colorSplash: { colorSplash: editState.colorSplash, ...updates },
    mirrorEffect: { mirrorEffect: editState.mirrorEffect, onUpdate: applyChange },
    dateStamp: {
      dateStamp: editState.dateStamp,
      onUpdate: (changes: Partial<EditState>) =>
        changes.dateStamp?.text !== editState.dateStamp.text ? applyNestedSliderChange(changes) : applyChange(changes),
    },
    templates: { editState: stateWithoutMask, applyChange, canvasRef },
    channelMixer: { editState: stateWithoutMask, applyChange: applyNestedSliderChange },
    gradientMap: { editState: stateWithoutMask, applyChange: applyNestedSliderChange },
    curves: {
      curves: editState.curves,
      onChange: (channel: string, points: [number, number][]) =>
        applyNestedSliderChange((s) => ({ ...s, curves: { ...s.curves, [channel]: points } })),
    },
    masks: {
      masks,
      onMasksChange: (next: Mask[]) =>
        next.length === masks.length ? applyNestedSliderChange({ masks: next }) : applyChange({ masks: next }),
    },
    hsl: {
      hsl: editState.hsl,
      onChange: (color: string, channel: keyof HSLChannel, value: number) =>
        applyNestedSliderChange((s) => ({ ...s, hsl: { ...s.hsl, [color]: { ...s.hsl[color], [channel]: value } } })),
    },
    colorWheel: {
      colorGrade: editState.colorGrade,
      onChange: (zone: string, value: ColorGradeZone) =>
        applyNestedSliderChange((s) => ({ ...s, colorGrade: { ...s.colorGrade, [zone]: value } })),
    },
    splitTone: {
      splitTone: editState.splitTone,
      onChange: (splitTone: SplitTone) => applyNestedSliderChange({ splitTone }),
    },
    stickers: {
      onAddSticker: (sticker: NewSticker) =>
        applyChange((s) => ({ ...s, shapeOverlays: [...(s.shapeOverlays || []), { ...sticker }] })),
    },
    layers: {
      textOverlays: editState.textOverlays,
      shapeOverlays: editState.shapeOverlays,
      layerVisibility: editState.layerVisibility,
      onToggleVisibility: (id: string | number) =>
        applyChange((s) => ({
          ...s,
          layerVisibility: { ...s.layerVisibility, [String(id)]: s.layerVisibility?.[String(id)] === false },
        })),
      onReorder: (type: LayerType, from: number, to: number) =>
        applyChange((s) => {
          const key = LAYER_KEYS[type]
          const items = [...(s[key] || [])]
          if (to < 0 || to >= items.length) return s
          const [item] = items.splice(from, 1)
          items.splice(to, 0, item)
          return { ...s, [key]: items }
        }),
      onDelete: (type: LayerType, index: number) =>
        applyChange((s) => {
          const key = LAYER_KEYS[type]
          return { ...s, [key]: (s[key] || []).filter((_, i) => i !== index) }
        }),
      onUpdateLayer: (type: LayerType, index: number, patch: Record<string, unknown>) => {
        const apply = 'opacity' in patch ? applyNestedSliderChange : applyChange
        apply((s) => {
          const key = LAYER_KEYS[type]
          return { ...s, [key]: (s[key] || []).map((item, i) => (i === index ? { ...item, ...patch } : item)) }
        })
      },
    },
  }
}
