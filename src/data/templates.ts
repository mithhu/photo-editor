import type { EditState, TextOverlay } from '../types'

export interface BuiltInTemplate {
  id: string
  name: string
  category: string
  preview: string
  texts: Partial<TextOverlay>[]
  edits: Partial<EditState>
}

export const TEMPLATES: BuiltInTemplate[] = [
  {
    id: 'ig-story-clean',
    name: 'Clean Story',
    category: 'story',
    preview: '📱',
    texts: [
      { text: 'YOUR TITLE', y: 0.15, fontSize: 48, color: '#ffffff', fontFamily: 'sans-serif', fontWeight: 'bold' },
      { text: 'Subtitle text here', y: 0.85, fontSize: 24, color: '#ffffff', fontFamily: 'sans-serif' },
    ],
    edits: {
      vignette: 0.3,
    },
  },
  {
    id: 'ig-story-bold',
    name: 'Bold Story',
    category: 'story',
    preview: '🔥',
    texts: [
      { text: 'BIG TITLE', y: 0.5, fontSize: 72, color: '#ff6b35', fontFamily: 'Impact', fontWeight: 'bold' },
    ],
    edits: {
      contrast: 1.2,
      saturation: 1.15,
      vignette: 0.4,
    },
  },
  {
    id: 'ig-post-minimal',
    name: 'Minimal Post',
    category: 'post',
    preview: '✨',
    texts: [
      { text: 'Caption here', y: 0.92, fontSize: 20, color: '#ffffff', fontFamily: 'serif', fontStyle: 'italic' },
    ],
    edits: {
      brightness: 0.95,
      contrast: 1.1,
    },
  },
  {
    id: 'ig-post-vintage',
    name: 'Vintage Post',
    category: 'post',
    preview: '📷',
    texts: [
      { text: '— YOUR TEXT —', y: 0.1, fontSize: 28, color: '#f5e6d3', fontFamily: 'serif' },
    ],
    edits: {
      preset: 'vintage',
      vignette: 0.5,
    },
  },
  {
    id: 'fb-cover-gradient',
    name: 'FB Cover',
    category: 'social',
    preview: '🌅',
    texts: [
      { text: 'YOUR NAME', y: 0.45, fontSize: 56, color: '#ffffff', fontFamily: 'sans-serif', fontWeight: 'bold' },
      { text: 'tagline goes here', y: 0.6, fontSize: 22, color: '#e0e0e0', fontFamily: 'sans-serif', fontStyle: 'italic' },
    ],
    edits: {
      vignette: 0.3,
      brightness: 0.9,
    },
  },
  {
    id: 'yt-thumb',
    name: 'YT Thumbnail',
    category: 'social',
    preview: '▶️',
    texts: [
      { text: 'CLICK BAIT!', y: 0.5, fontSize: 64, color: '#ffff00', fontFamily: 'Impact', fontWeight: 'bold', rotation: -5 },
    ],
    edits: {
      saturation: 1.3,
      contrast: 1.25,
    },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    category: 'style',
    preview: '🎬',
    texts: [],
    edits: {
      preset: 'cinematic',
      vignette: 0.5,
      contrast: 1.15,
      brightness: 0.9,
      splitTone: {
        highlightHue: 0.1,
        highlightSat: 0.3,
        shadowHue: 0.6,
        shadowSat: 0.4,
        balance: 0,
      },
    },
  },
  {
    id: 'moody',
    name: 'Moody',
    category: 'style',
    preview: '🌙',
    texts: [],
    edits: {
      brightness: 0.85,
      contrast: 1.2,
      saturation: 0.8,
      vignette: 0.6,
      colorGrade: {
        shadows: { r: 0, g: 0, b: 0.3 },
        midtones: { r: 0, g: 0, b: 0 },
        highlights: { r: 0.2, g: 0.1, b: 0 },
      },
    },
  },
]
