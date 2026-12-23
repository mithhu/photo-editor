import type { ChannelMixer, EditState, SelectionCommand } from '../../types'

export interface TabItem {
  id: string
  icon: string
  label: string
}

/** Numeric EditState fields that a slider can drive directly */
type NumericKey = { [K in keyof EditState]: EditState[K] extends number ? K : never }[keyof EditState]

interface ToneSlider {
  key: NumericKey
  label: string
  min?: number
  max?: number
  defaultValue: number
}

interface EffectSlider {
  key: NumericKey
  title: string
  label: string
  compactLabel?: string
  max: number
  hint?: string
}

interface SelectionAction {
  op: SelectionCommand
  label: string
  compactLabel: string
}

export const PRIMARY_TABS: TabItem[] = [
  { id: 'filters', icon: '✦', label: 'Filters' },
  { id: 'beauty', icon: '✨', label: 'Beauty' },
  { id: 'funai', icon: '🎭', label: 'Fun AI' },
  { id: 'stickers', icon: '🎪', label: 'Stickers' },
  { id: 'effects', icon: '🌟', label: 'Effects' },
  { id: 'ai', icon: '⚡', label: 'AI' },
  { id: 'crop', icon: '⬡', label: 'Crop' },
  { id: 'draw', icon: '✎', label: 'Draw' },
]

export const MORE_TABS: TabItem[] = [
  { id: 'quotes', icon: '💬', label: 'Quotes' },
  { id: 'splash', icon: '🎯', label: 'Splash' },
  { id: 'mirror', icon: '🪞', label: 'Mirror' },
  { id: 'datestamp', icon: '📅', label: 'Date' },
  { id: 'adjust', icon: '☀', label: 'Adjust' },
  { id: 'color', icon: '🎨', label: 'Color' },
  { id: 'score', icon: '💯', label: 'Score' },
  { id: 'resize', icon: '↔', label: 'Resize' },
  { id: 'frames', icon: '▣', label: 'Frames' },
  { id: 'layers', icon: '◫', label: 'Layers' },
  { id: 'templates', icon: '▦', label: 'Templates' },
]

/** Sliders above the white balance presets */
export const LIGHT_SLIDERS: ToneSlider[] = [
  { key: 'brightness', label: 'Brightness', defaultValue: 1 },
  { key: 'contrast', label: 'Contrast', defaultValue: 1 },
  { key: 'saturation', label: 'Saturation', defaultValue: 1 },
  { key: 'exposure', label: 'Exposure', min: 0.5, max: 1.5, defaultValue: 1 },
  { key: 'highlights', label: 'Highlights', min: 0.5, max: 1.5, defaultValue: 1 },
  { key: 'shadows', label: 'Shadows', min: 0.5, max: 1.5, defaultValue: 1 },
  { key: 'warmth', label: 'Warmth', min: -1, max: 1, defaultValue: 0 },
  { key: 'tint', label: 'Tint', min: -1, max: 1, defaultValue: 0 },
]

/** Sliders below the white balance presets */
export const DETAIL_SLIDERS: ToneSlider[] = [
  { key: 'vibrance', label: 'Vibrance', min: -1, max: 1, defaultValue: 0 },
  { key: 'clarity', label: 'Clarity', min: -1, max: 1, defaultValue: 0 },
  { key: 'dehaze', label: 'Dehaze', min: -1, max: 1, defaultValue: 0 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 1, defaultValue: 0 },
]

/** Same units as the Warmth and Tint sliders above. A tint below 0 is pinker, which cancels green light. */
export const WHITE_BALANCE_PRESETS = [
  { label: '☀️ Daylight', warmth: 0, tint: 0 },
  { label: '☁️ Cloudy', warmth: 0.27, tint: -0.07 },
  { label: '🏠 Shade', warmth: 0.4, tint: -0.13 },
  { label: '💡 Tungsten', warmth: -0.5, tint: -0.17 },
  { label: '💡 Fluorescent', warmth: -0.17, tint: -0.27 },
  { label: '📸 Flash', warmth: 0.1, tint: -0.03 },
]

export const EFFECT_SLIDERS: EffectSlider[] = [
  { key: 'chromaticAberration', title: 'Chromatic Aberration', label: 'Shift', compactLabel: 'CA', max: 20 },
  { key: 'sharpen', title: 'Sharpen', label: 'Amount', max: 100 },
  { key: 'glitch', title: 'Glitch', label: 'Intensity', max: 100 },
  { key: 'oilPaint', title: 'Oil Paint', label: 'Radius', max: 10 },
  { key: 'posterize', title: 'Posterize', label: 'Levels', max: 20, hint: '0 = off, 2-20 = color levels' },
  { key: 'solarize', title: 'Solarize', label: 'Threshold', max: 255 },
  { key: 'emboss', title: 'Emboss', label: 'Amount', max: 100 },
]

export const PERSPECTIVE_SLIDERS = [
  { key: 'horizontal', label: 'Horizontal', limit: 45, step: 0.5 },
  { key: 'vertical', label: 'Vertical', limit: 45, step: 0.5 },
  { key: 'rotation', label: 'Fine rotation', limit: 180, step: 0.1 },
] as const

export const CROP_RATIO_LABELS: Record<string, string> = {
  original: 'Original',
  custom: 'Custom',
}

export const FILM_CATEGORIES = ['classic', 'trending']

export const FILTER_CATEGORIES = [
  'popular', 'mood', 'style', 'aesthetic', 'trending', 'portrait', 'film',
  'retro', 'creative', 'glow', 'y2k', 'film-analog', 'selfie', 'viral',
]

export const SHAPES = [
  { type: 'circle', icon: '●' },
  { type: 'square', icon: '■' },
  { type: 'triangle', icon: '▲' },
  { type: 'star', icon: '★' },
  { type: 'heart', icon: '♥' },
  { type: 'arrow-right', icon: '→' },
  { type: 'arrow-up', icon: '↑' },
]

export const SELECTION_ACTIONS: SelectionAction[] = [
  { op: 'remove', label: 'Remove & fill', compactLabel: 'Remove' },
  { op: 'erase', label: 'Delete', compactLabel: 'Delete' },
  { op: 'desaturate', label: 'Desaturate', compactLabel: 'Desat' },
  { op: 'brighten', label: 'Brighten', compactLabel: 'Bright' },
  { op: 'darken', label: 'Darken', compactLabel: 'Dark' },
]

export const DUOTONE_PRESETS = [
  { name: 'Classic', shadows: '#1a1a2e', highlights: '#e8d5b7' },
  { name: 'Cyan', shadows: '#00304e', highlights: '#c1e8ff' },
  { name: 'Sepia', shadows: '#2a1a0a', highlights: '#e8c88a' },
  { name: 'Night', shadows: '#0a0a3a', highlights: '#8888ff' },
  { name: 'Sunset', shadows: '#2d1b3d', highlights: '#ff9e6d' },
  { name: 'Forest', shadows: '#0a2a1a', highlights: '#a8e6a3' },
  { name: 'IR', shadows: '#1a0a2a', highlights: '#ff6b9d' },
  { name: 'Gold', shadows: '#1a1400', highlights: '#ffd700' },
  { name: 'Ice', shadows: '#0a1a2a', highlights: '#e0f0ff' },
  { name: 'Neon', shadows: '#0d0221', highlights: '#ff00ff' },
  { name: 'Ember', shadows: '#1a0505', highlights: '#ff4422' },
  { name: 'Ocean', shadows: '#001122', highlights: '#44ddaa' },
]

export const DEFAULT_CHANNEL_MIXER: ChannelMixer = {
  red: { r: 100, g: 0, b: 0 },
  green: { r: 0, g: 100, b: 0 },
  blue: { r: 0, g: 0, b: 100 },
}
