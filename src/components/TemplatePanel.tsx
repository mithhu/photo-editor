import { tabListProps, tabProps } from '../utils/tabs'
import { useState, type RefObject } from 'react'
import { newText } from '../data/newText'
import { TEMPLATES, type BuiltInTemplate } from '../data/templates'
import { layoutText } from '../render/textLayout'
import { previewLayoutSize } from '../utils/previewPixels'
import { keepReadable, placeText, type MeasureText } from '../utils/placeText'
import { addTried, withoutTried } from '../state/triedText'
import type { EditState, TextOverlay } from '../types'
import { TEXT_TEMPLATES, TEXT_TEMPLATE_CATEGORIES } from '../data/textTemplates'
import type { TextTemplate } from '../data/textTemplates'

interface CustomTemplate {
  id: string
  name: string
  category: string
  state: Partial<EditState>
  createdAt: number
}

const CUSTOM_TEMPLATES_KEY = 'photosai-custom-templates'

/** Marks text a built-in template added, so the next one can replace it while it still says the same */
const TEMPLATE_TEXT = 'template-'
const TEMPLATE_WORDS: ReadonlySet<string | undefined> = new Set(TEMPLATES.flatMap((t) => t.texts.map((o) => o.text)))
const isUntouched = (t: TextOverlay): boolean => String(t.id).startsWith(TEMPLATE_TEXT) && TEMPLATE_WORDS.has(t.text)

function textMeasurer(): MeasureText {
  const ctx = document.createElement('canvas').getContext('2d')!
  return (text, photo) => {
    const { width, height, lines } = layoutText(ctx, text, photo.w, photo.h)
    return { width, height, lines: lines.length }
  }
}

/** Average colour of the preview behind a text */
function colourBehind(canvas: HTMLCanvasElement, text: TextOverlay, measure: MeasureText): [number, number, number] {
  const photo = previewLayoutSize(canvas)
  const { width, height } = measure(text, photo)
  const perPixel = canvas.width / photo.w
  const spot = document.createElement('canvas')
  spot.width = 16
  spot.height = 4
  const ctx = spot.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  const x = Math.max(0, text.x * photo.w - width / 2), y = Math.max(0, text.y * photo.h - height / 2)
  ctx.drawImage(canvas, x * perPixel, y * perPixel, Math.min(width, photo.w - x) * perPixel, Math.min(height, photo.h - y) * perPixel, 0, 0, 16, 4)
  const { data } = ctx.getImageData(0, 0, 16, 4)
  const sum: [number, number, number] = [0, 0, 0]
  for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += data[i + c] / (16 * 4)
  return sum
}

interface TemplatePanelProps {
  applyChange: (updater: ((prev: EditState) => EditState) | Partial<EditState>) => void
  editState: EditState | undefined
  canvasRef: RefObject<HTMLCanvasElement | null>
}

export function TemplatePanel({ applyChange, editState, canvasRef }: TemplatePanelProps) {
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
      filterStrength,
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
        filterStrength,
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
    const { textOverlays: texts = [], shapeOverlays: shapes = [], ...edits } = template.state
    applyChange((s) => {
      // Applying a template twice must not double what it added
      const keptTexts = (s.textOverlays || []).filter((mine) => !texts.some((t) => t.id === mine.id && t.text === mine.text))
      const keptShapes = (s.shapeOverlays || []).filter((mine) => !shapes.some((t) => t.id === mine.id))
      const taken = new Set(keptTexts.map((t) => t.id))
      return {
        ...s,
        filterStrength: 1,
        ...edits,
        textOverlays: [...keptTexts, ...texts.map((t) => (taken.has(t.id) ? { ...t, id: `${t.id}-${Date.now()}` } : t))],
        shapeOverlays: [...keptShapes, ...shapes],
      }
    })
  }

  const place = (texts: Partial<TextOverlay>[], existing: TextOverlay[], idPrefix: string): TextOverlay[] => {
    const added = texts.map((t, i) => newText(`${idPrefix}${Date.now() + i}`, t))
    const canvas = canvasRef.current
    if (!canvas) return added
    const measure = textMeasurer()
    return placeText(added, existing, previewLayoutSize(canvas), measure)
      .map((t) => keepReadable(t, colourBehind(canvas, t, measure)))
  }

  const handleApplyTemplate = (template: BuiltInTemplate): void => {
    setSelectedTemplateId(template.id)
    applyChange((s) => {
      const kept = template.texts.length > 0 ? withoutTried(s.textOverlays || []).filter((t) => !isUntouched(t)) : s.textOverlays || []
      return { ...s, filterStrength: 1, ...template.edits, textOverlays: addTried(kept, place(template.texts, kept, TEMPLATE_TEXT)) }
    })
  }

  const handleTextTemplate = (template: TextTemplate): void => {
    setAppliedTextTemplateId(template.id)
    applyChange((s) => {
      const existing = withoutTried(s.textOverlays || [])
      return { ...s, textOverlays: addTried(existing, place(template.overlays, existing, '')) }
    })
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
