export interface HSLChannel {
  h: number
  s: number
  l: number
}

export interface CurvePoints {
  rgb: [number, number][]
  red: [number, number][]
  green: [number, number][]
  blue: [number, number][]
}

export interface ColorGradeZone {
  r: number
  g: number
  b: number
}

export interface SplitTone {
  highlightHue: number
  highlightSat: number
  shadowHue: number
  shadowSat: number
  balance: number
}

export interface TiltShift {
  mode: string
  position: number
  size: number
  blur: number
}

export interface Frame {
  type: string
  color: string
  width: number
}

export interface Grain {
  amount: number
  size: number
}

export interface SelectiveColor {
  enabled: boolean
  hue: number
  range: number
}

export interface LightLeak {
  type: string
  intensity: number
}

export interface Resize {
  width: number
  height: number
  lockAspect: boolean
}

export interface GradientMap {
  enabled: boolean
  shadows: string
  highlights: string
  intensity: number
}

export interface ChannelMixerChannel {
  r: number
  g: number
  b: number
}

export interface ChannelMixer {
  red: ChannelMixerChannel
  green: ChannelMixerChannel
  blue: ChannelMixerChannel
}

export interface Perspective {
  horizontal: number
  vertical: number
  rotation: number
  /** Zoom in so that no empty corners show. Missing in projects saved before it existed, which must keep their look. */
  fill?: boolean
}

export interface BeautySettings {
  smooth: number
  blemish: number
  evenness: number
  brightenEyes: number
  teethWhiten: number
}

export interface ReshapeSettings {
  slimFace: number
  biggerEyes: number
  noseSlim: number
  jawline: number
}

export interface MakeupItem {
  color: string
  opacity: number
}

export interface MakeupSettings {
  lipstick: MakeupItem
  blush: MakeupItem
  eyeliner: MakeupItem
  eyeshadow: MakeupItem
}

export interface TextOverlay {
  id: string
  text: string
  x: number
  y: number
  fontSize: number
  color: string
  fontFamily: string
  fontWeight: string
  fontStyle: string
  textShadow: boolean
  opacity: number
  rotation: number
  blendMode?: string
  [key: string]: unknown
}

export interface ShapeOverlay {
  id: string | number
  type: string
  x: number
  y: number
  size: number
  color: string
  rotation?: number
  opacity?: number
  blendMode?: string
  emoji?: string
  [key: string]: unknown
}

export interface BrushStroke {
  tool: string
  color: string
  size: number
  opacity: number
  points: { x: number; y: number }[]
}

export type SelectionOp = 'erase' | 'desaturate' | 'brighten' | 'darken'
/** What the wand panel can do with a selection; 'remove' fills it from its surroundings */
export type SelectionCommand = SelectionOp | 'remove'

/** Clone/heal stroke. All values are fractions of the source photo's size. */
export interface HealOp {
  type: 'heal'
  points: { x: number; y: number }[]
  /** Offset from the painted spot to the sampled spot */
  dx: number
  dy: number
  /** Fraction of the source width */
  radius: number
}

/** Edit limited to a wand selection; the mask covers the whole source photo. */
export interface SelectionEdit {
  type: 'selection'
  op: SelectionOp
  /** One byte per pixel. A plain buffer, as React's dev build walks typed arrays item by item */
  mask: ArrayBuffer
  width: number
  height: number
}

/**
 * A removed object: the pixels that replace it, worked out once and then only
 * drawn. Position and size are fractions of the source photo.
 */
export interface RemoveOp {
  type: 'remove'
  x: number
  y: number
  w: number
  h: number
  /** Size of the patch in pixels */
  width: number
  height: number
  /** Uint32 pairs, row by row: pixels to skip, then pixels to replace */
  runs: ArrayBuffer
  /** RGBA of the replaced pixels only, in order */
  pixels: ArrayBuffer
}

export type RetouchOp = HealOp | SelectionEdit | RemoveOp

export interface EditState {
  /** Healing and selection edits, replayed onto the original photo in order */
  retouch: RetouchOp[]
  brightness: number
  contrast: number
  saturation: number
  exposure: number
  highlights: number
  shadows: number
  warmth: number
  tint: number
  vibrance: number
  clarity: number
  dehaze: number
  vignette: number
  rotation: number
  flipH: boolean
  flipV: boolean
  cropRatio: string
  preset: string
  /** How much of the filter to use, 0 to 1 */
  filterStrength: number
  zoom: number
  panX: number
  panY: number
  textOverlays: TextOverlay[]
  shapeOverlays: ShapeOverlay[]
  layerVisibility: Record<string, boolean>
  customCrop: { x: number; y: number; w: number; h: number } | null
  perspective: Perspective
  brushStrokes: BrushStroke[]
  drawingMode: 'brush' | 'eraser' | 'heal' | 'remove' | 'wand' | 'blur' | 'picker' | 'crop' | null
  selectionMask: ArrayBuffer | null
  /** Pixel dimensions of selectionMask */
  selectionSize: { w: number; h: number } | null
  wandTolerance: number
  healSource: { x: number; y: number } | null
  brushColor: string
  brushSize: number
  /** Size of Heal and Remove; null until one of them is opened for this photo */
  retouchSize: number | null
  brushOpacity: number
  hsl: Record<string, HSLChannel>
  curves: CurvePoints
  colorGrade: {
    shadows: ColorGradeZone
    midtones: ColorGradeZone
    highlights: ColorGradeZone
  }
  splitTone: SplitTone
  masks: unknown[]
  filmEmulation: string | null
  filmIntensity: number
  filmGrain: number
  tiltShift: TiltShift
  frame: Frame
  pickedColor: string | null
  grain: Grain
  selectiveColor: SelectiveColor
  lightLeak: LightLeak
  lut: unknown
  lutName: string | null
  resize: Resize
  gradientMap: GradientMap
  chromaticAberration: number
  sharpen: number
  glitch: number
  oilPaint: number
  posterize: number
  solarize: number
  emboss: number
  channelMixer: ChannelMixer
  beauty: BeautySettings
  faceReshape: ReshapeSettings
  makeup: MakeupSettings
  emotion: EmotionSettings
  ageTransform: AgeTransformSettings
  effectOverlay: EffectOverlay
  faceStickers: FaceStickerInstance[]
  colorSplash: ColorSplash
  mirrorEffect: MirrorEffect
  dateStamp: DateStamp
}

export interface ColorSplash {
  enabled: boolean
  hue: number
  range: number
  saturation: number
}

export interface MirrorEffect {
  type: 'none' | 'horizontal' | 'vertical' | 'quad' | 'kaleidoscope'
}

export interface DateStamp {
  enabled: boolean
  format: string
  text: string
  position: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  color: string
  style: 'film' | 'digital' | 'minimal' | 'retro' | 'polaroid'
}

export interface FaceStickerInstance {
  id: string
  stickerId: string
  emoji: string
  anchor: string
  offsetY: number
  scale: number
  rotation: number
  /** Where it was dragged to, in fractions of the source photo */
  photoPosition?: { x: number; y: number }
  /** The same in fractions of the picture as shown, in projects saved by older versions */
  manualX?: number
  manualY?: number
}

export interface EffectOverlay {
  type: string
  intensity: number
  seed: number
}

export type EmotionType = 'none' | 'laugh' | 'cry' | 'angry' | 'surprised' | 'sad'

export interface EmotionSettings {
  type: EmotionType
  intensity: number
}

export interface AgeTransformSettings {
  offset: number // -20 to +40
  intensity: number // 0-100
}

export interface CelebrityMatch {
  name: string
  matchPercent: number
  bestFeature: string
}

export interface FaceMetrics {
  faceAspectRatio: number
  eyeDistanceRatio: number
  noseLengthRatio: number
  lipFullnessRatio: number
  jawlineWidth: number
  foreheadRatio: number
  eyeSizeRatio: number
  chinRatio: number
  eyebrowHeightRatio: number
  mouthWidthRatio: number
}

export interface FaceKeypoint {
  x: number
  y: number
  z?: number
  name?: string
}

export interface DetectedFace {
  keypoints: FaceKeypoint[]
}
