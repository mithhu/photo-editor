import { tabListProps, tabProps } from '../utils/tabs'
import { useState } from 'react'
import type { EditState } from '../types'
import { TEXT_TEMPLATES, TEXT_TEMPLATE_CATEGORIES } from '../data/textTemplates'
import type { TextTemplate } from '../data/textTemplates'

interface BuiltInTemplate {
  id: string
  name: string
  category: string
  preview: string
  apply: (applyChange: (updater: ((prev: EditState) => EditState) | Partial<EditState>) => void) => void
}

interface CustomTemplate {
  id: string
  name: string
  category: string
  state: Partial<EditState>
  createdAt: number
}

const TEMPLATES: BuiltInTemplate[] = [
  {
    id: 'ig-story-clean',
    name: 'Clean Story',
    category: 'story',
    preview: '📱',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        textOverlays: [
          {
            id: String(Date.now()),
            text: 'YOUR TITLE',
            x: 0.5,
            y: 0.15,
            fontSize: 48,
            color: '#ffffff',
            fontFamily: 'sans-serif',
            fontWeight: 'bold',
            fontStyle: 'normal',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
          {
            id: String(Date.now() + 1),
            text: 'Subtitle text here',
            x: 0.5,
            y: 0.85,
            fontSize: 24,
            color: '#ffffff',
            fontFamily: 'sans-serif',
            fontWeight: 'normal',
            fontStyle: 'normal',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
        ],
        vignette: 0.3,
      }))
    },
  },
  {
    id: 'ig-story-bold',
    name: 'Bold Story',
    category: 'story',
    preview: '🔥',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        textOverlays: [
          {
            id: String(Date.now()),
            text: 'BIG TITLE',
            x: 0.5,
            y: 0.5,
            fontSize: 72,
            color: '#ff6b35',
            fontFamily: 'Impact',
            fontWeight: 'bold',
            fontStyle: 'normal',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
        ],
        contrast: 1.2,
        saturation: 1.15,
        vignette: 0.4,
      }))
    },
  },
  {
    id: 'ig-post-minimal',
    name: 'Minimal Post',
    category: 'post',
    preview: '✨',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        textOverlays: [
          {
            id: String(Date.now()),
            text: 'Caption here',
            x: 0.5,
            y: 0.92,
            fontSize: 20,
            color: '#ffffff',
            fontFamily: 'serif',
            fontWeight: 'normal',
            fontStyle: 'italic',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
        ],
        brightness: 0.95,
        contrast: 1.1,
      }))
    },
  },
  {
    id: 'ig-post-vintage',
    name: 'Vintage Post',
    category: 'post',
    preview: '📷',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        preset: 'vintage',
        textOverlays: [
          {
            id: String(Date.now()),
            text: '— YOUR TEXT —',
            x: 0.5,
            y: 0.1,
            fontSize: 28,
            color: '#f5e6d3',
            fontFamily: 'serif',
            fontWeight: 'normal',
            fontStyle: 'normal',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
        ],
        vignette: 0.5,
      }))
    },
  },
  {
    id: 'fb-cover-gradient',
    name: 'FB Cover',
    category: 'social',
    preview: '🌅',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        textOverlays: [
          {
            id: String(Date.now()),
            text: 'YOUR NAME',
            x: 0.5,
            y: 0.45,
            fontSize: 56,
            color: '#ffffff',
            fontFamily: 'sans-serif',
            fontWeight: 'bold',
            fontStyle: 'normal',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
          {
            id: String(Date.now() + 1),
            text: 'tagline goes here',
            x: 0.5,
            y: 0.6,
            fontSize: 22,
            color: '#e0e0e0',
            fontFamily: 'sans-serif',
            fontWeight: 'normal',
            fontStyle: 'italic',
            textShadow: true,
            opacity: 1,
            rotation: 0,
          },
        ],
        vignette: 0.3,
        brightness: 0.9,
      }))
    },
  },
  {
    id: 'yt-thumb',
    name: 'YT Thumbnail',
    category: 'social',
    preview: '▶️',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        textOverlays: [
          {
            id: String(Date.now()),
            text: 'CLICK BAIT!',
            x: 0.5,
            y: 0.5,
            fontSize: 64,
            color: '#ffff00',
            fontFamily: 'Impact',
            fontWeight: 'bold',
            fontStyle: 'normal',
            textShadow: true,
            opacity: 1,
            rotation: -5,
          },
        ],
        saturation: 1.3,
        contrast: 1.25,
      }))
    },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    category: 'style',
    preview: '🎬',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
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
      }))
    },
  },
  {
    id: 'moody',
    name: 'Moody',
    category: 'style',
    preview: '🌙',
    apply: (applyChange) => {
      applyChange((s) => ({
        ...s,
        brightness: 0.85,
        contrast: 1.2,
        saturation: 0.8,
        vignette: 0.6,
        colorGrade: {
          shadows: { r: 0, g: 0, b: 0.3 },
          midtones: { r: 0, g: 0, b: 0 },
          highlights: { r: 0.2, g: 0.1, b: 0 },
        },
      }))
    },
  },
]

const CUSTOM_TEMPLATES_KEY = 'photosai-custom-templates'

interface TemplatePanelProps {
  applyChange: (updater: ((prev: EditState) => EditState) | Partial<EditState>) => void
  editState: EditState | undefined
}

export function TemplatePanel({ applyChange, editState }: TemplatePanelProps) {
  const [activeCategory, setActiveCategory] = useState<string>('all')
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [textTemplateCategory, setTextTemplateCategory] = useState<string>('all')
  const [appliedTextTemplateId, setAppliedTextTemplateId] = useState<string | null>(null)

  const isReset = editState?.preset === 'none' && editState?.vignette === 0 && editState?.textOverlays?.length === 0
  const effectiveSelectedId = isReset ? null : selectedTemplateId
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_TEMPLATES_KEY)
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })
  const [showSaveForm, setShowSaveForm] = useState<boolean>(false)
  const [templateName, setTemplateName] = useState<string>('')

  const saveTemplate = (): void => {
    if (!templateName.trim() || !editState) return
    const {
      preset,
      brightness,
      contrast,
      saturation,
      exposure,
      highlights,
      shadows,
      warmth,
      tint,
      vibrance,
      clarity,
      dehaze,
      vignette,
      colorGrade,
      splitTone,
      hsl,
      curves,
      masks,
      textOverlays,
      shapeOverlays,
    } = editState

    const newTemplate: CustomTemplate = {
      id: `custom-${Date.now()}`,
      name: templateName.trim(),
      category: 'custom',
      state: {
        preset,
        brightness,
        contrast,
        saturation,
        exposure,
        highlights,
        shadows,
        warmth,
        tint,
        vibrance,
        clarity,
        dehaze,
        vignette,
        colorGrade,
        splitTone,
        hsl,
        curves,
        masks,
        textOverlays,
        shapeOverlays,
      },
      createdAt: Date.now(),
    }

    const updated = [newTemplate, ...customTemplates]
    setCustomTemplates(updated)
    localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(updated))
    setTemplateName('')
    setShowSaveForm(false)
  }

  const deleteCustomTemplate = (id: string): void => {
    const updated = customTemplates.filter((t) => t.id !== id)
    setCustomTemplates(updated)
    localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(updated))
  }

  const applyCustomTemplate = (template: CustomTemplate): void => {
    setSelectedTemplateId(template.id)
    applyChange((s) => ({ ...s, ...template.state }))
  }

  const handleApplyTemplate = (template: BuiltInTemplate): void => {
    setSelectedTemplateId(template.id)
    template.apply(applyChange)
  }

  const handleTextTemplate = (template: TextTemplate): void => {
    setAppliedTextTemplateId(template.id)
    const newOverlays = template.overlays.map((o, i) => ({
      id: String(Date.now() + i),
      text: 'Your text here',
      x: 0.5,
      y: 0.5,
      fontSize: 32,
      color: '#ffffff',
      fontFamily: 'sans-serif',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textShadow: true,
      opacity: 1,
      rotation: 0,
      ...o,
    }))
    applyChange((s) => ({
      ...s,
      textOverlays: [...(s.textOverlays || []), ...newOverlays],
    }))
  }

  const filteredTextTemplates =
    textTemplateCategory === 'all'
      ? TEXT_TEMPLATES
      : TEXT_TEMPLATES.filter((t) => t.category === textTemplateCategory)

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'story', label: 'Stories' },
    { id: 'post', label: 'Posts' },
    { id: 'social', label: 'Social' },
    { id: 'style', label: 'Styles' },
  ]

  const filtered =
    activeCategory === 'all'
      ? TEMPLATES
      : TEMPLATES.filter((t) => t.category === activeCategory)

  return (
    <div className="bg-zinc-900/80 rounded-xl p-4 border border-zinc-800">
      <h3 className="text-sm font-semibold text-zinc-300 mb-3">Templates</h3>

      {/* Save as Template */}
      <div className="mb-3">
        {!showSaveForm ? (
          <button
            type="button"
            onClick={() => setShowSaveForm(true)}
            className="w-full py-2 text-xs bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg border border-dashed border-zinc-600 hover:border-indigo-500/50 transition-colors"
          >
            + Save Current as Template
          </button>
        ) : (
          <div className="flex gap-2">
            <input
              type="text"
              value={templateName}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTemplateName(e.target.value)}
              placeholder="Template name..."
              aria-label="Template name"
              className="flex-1 min-w-0 bg-zinc-800 text-sm text-zinc-200 rounded-lg px-3 py-2 border border-zinc-700 focus:border-indigo-500 outline-none"
              autoFocus
              onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && saveTemplate()}
            />
            <button
              type="button"
              onClick={saveTemplate}
              className="px-3 py-2 bg-indigo-500 text-white rounded-lg text-xs font-medium"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setShowSaveForm(false)}
              aria-label="Cancel"
              className="px-2 py-2 bg-zinc-700 text-zinc-300 rounded-lg text-xs"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* My Templates */}
      {customTemplates.length > 0 && (
        <div className="mb-4">
          <h4 className="text-xs text-zinc-500 font-medium mb-2">My Templates</h4>
          <div className="grid grid-cols-2 gap-2">
            {customTemplates.map((t) => {
              const isSelected = effectiveSelectedId === t.id
              return (
              <div key={t.id} className="relative group">
                <button
                  type="button"
                  onClick={() => applyCustomTemplate(t)}
                  aria-pressed={isSelected}
                  className={`w-full p-3 rounded-lg text-center transition-all border ${
                    isSelected
                      ? 'bg-indigo-500/20 border-indigo-500 ring-1 ring-indigo-500/50'
                      : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 hover:border-indigo-500/50'
                  }`}
                >
                  <span className="text-2xl block mb-1" aria-hidden>🎨</span>
                  <span className={`text-xs truncate block ${isSelected ? 'text-indigo-300 font-medium' : 'text-zinc-300'}`}>{t.name}</span>
                  {isSelected && <span className="block text-[9px] text-indigo-400 mt-0.5">Applied</span>}
                </button>
                <button
                  type="button"
                  onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
                    e.stopPropagation()
                    deleteCustomTemplate(t.id)
                  }}
                  aria-label={`Delete template ${t.name}`}
                  className="dot absolute top-1 right-1 w-5 h-5 pointer-coarse:w-7 pointer-coarse:h-7 bg-red-600 text-white rounded-full text-xs opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity"
                >
                  ×
                </button>
              </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Category tabs */}
      <div {...tabListProps('Template categories')} className="flex gap-1 mb-3 overflow-x-auto scrollbar-none">
        {categories.map((cat) => (
          <button
            key={cat.id}
            {...tabProps(activeCategory === cat.id)}
            type="button"
            onClick={() => setActiveCategory(cat.id)}
            className={`px-3 py-1 text-xs rounded-full whitespace-nowrap transition-colors ${
              activeCategory === cat.id
                ? 'bg-indigo-500 text-white'
                : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Template grid */}
      <div role="tabpanel" aria-label="Templates" className="grid grid-cols-2 gap-2">
        {filtered.map((template) => {
          const isSelected = effectiveSelectedId === template.id
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => handleApplyTemplate(template)}
              aria-pressed={isSelected}
              className={`p-3 rounded-lg text-center transition-all border ${
                isSelected
                  ? 'bg-indigo-500/20 border-indigo-500 ring-1 ring-indigo-500/50'
                  : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 hover:border-indigo-500/50'
              }`}
            >
              <span className="text-2xl block mb-1" aria-hidden>{template.preview}</span>
              <span className={`text-xs ${isSelected ? 'text-indigo-300 font-medium' : 'text-zinc-300'}`}>
                {template.name}
              </span>
              {isSelected && (
                <span className="block text-[9px] text-indigo-400 mt-0.5">Applied</span>
              )}
            </button>
          )
        })}
      </div>

      {/* ── Text Templates ─────────────────────────────── */}
      <div className="mt-5 pt-4 border-t border-zinc-700">
        <h3 className="text-sm font-semibold text-zinc-300 mb-3">Text Templates</h3>

        <div {...tabListProps('Text template categories')} className="flex gap-1 mb-3 overflow-x-auto scrollbar-none">
          {TEXT_TEMPLATE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              {...tabProps(textTemplateCategory === cat.id)}
              type="button"
              onClick={() => setTextTemplateCategory(cat.id)}
              className={`px-3 py-1 text-xs rounded-full whitespace-nowrap transition-colors ${
                textTemplateCategory === cat.id
                  ? 'bg-indigo-500 text-white'
                  : 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div role="tabpanel" aria-label="Text templates" className="grid grid-cols-2 gap-2">
          {filteredTextTemplates.map((template) => {
            const isApplied = appliedTextTemplateId === template.id
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => handleTextTemplate(template)}
                aria-pressed={isApplied}
                className={`p-3 rounded-lg text-center transition-all border ${
                  isApplied
                    ? 'bg-indigo-500/20 border-indigo-500 ring-1 ring-indigo-500/50'
                    : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 hover:border-indigo-500/50'
                }`}
              >
                <span className="text-2xl block mb-1" aria-hidden>{template.preview}</span>
                <span className={`text-xs truncate block ${isApplied ? 'text-indigo-300 font-medium' : 'text-zinc-300'}`}>
                  {template.name}
                </span>
                {isApplied && (
                  <span className="block text-[9px] text-indigo-400 mt-0.5">Applied</span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
