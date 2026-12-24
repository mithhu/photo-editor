import { useState, type ReactNode } from 'react'
import { useFixPhotos, type FixItem } from '../hooks/useFixPhotos'
import { useIncomingPhotos } from '../hooks/useIncomingPhotos'
import { withoutNoise } from '../render/fixPhoto'
import { editsForFix, FIXES, type Fix } from '../render/fixPlan'
import type { EditState } from '../types'
import { announce } from '../utils/announce'
import { canvasToDataUrl, loadPhoto } from '../utils/photoCanvas'
import { toDataUrl } from '../utils/openPhoto'
import { saveFiles } from '../utils/saveFiles'
import { CompareView } from './CompareView'

const LABELS: Record<Fix, string> = { light: 'Light', colour: 'Colour', noise: 'Noise' }

export interface PhotoForEditor {
  imageSrc: string
  original: string
  edits: EditState
}

interface FixPhotosProps {
  files: File[]
  onOpenEditor: (photo: PhotoForEditor) => void
  onBack: () => void
}

/** The photo as large as fits its box, which must be a size container */
const fitWidth = ({ w, h }: { w: number; h: number }): string => `min(100cqw, ${(100 * w) / h}cqh, ${w * 2}px)`

function Spinner({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-black/70 text-sm text-white">
      <span aria-hidden className="animate-spin w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
      {children}
    </div>
  )
}

function Photo({ item }: { item: FixItem }): React.JSX.Element {
  if (item.status === 'failed') return <p role="alert" className="max-w-sm text-center text-sm text-red-300">{item.error}</p>
  const busy = item.status === 'waiting'
  if (!item.size || !item.original) return <Spinner>Opening...</Spinner>
  const width = fitWidth(item.size)
  return (
    <div className="relative">
      {item.result
        ? <CompareView key={item.id} edited={item.result.url} original={item.original} width={width} reveal className="rounded-lg shadow-2xl" />
        : <img src={item.original} alt={item.file.name} className="block h-auto max-w-none rounded-lg shadow-2xl" style={{ width }} />}
      {busy && <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><Spinner>Fixing...</Spinner></div>}
    </div>
  )
}

/** Drop photos in, get better ones out. Everything else is in the full editor. */
export function FixPhotos({ files, onOpenEditor, onBack }: FixPhotosProps): React.JSX.Element {
  const { items, selected, select, add, toggle } = useFixPhotos(files)
  const [saving, setSaving] = useState<boolean>(false)
  const [opening, setOpening] = useState<boolean>(false)
  const [problem, setProblem] = useState<string | null>(null)
  const dragging = useIncomingPhotos(add)

  const done = items.filter((item) => item.status === 'done')
  const remaining = items.filter((item) => item.status === 'waiting').length
  const { use } = selected
  const untouched = selected.status === 'done' && !!use && !FIXES.some((fix) => use[fix])

  const save = async (which: FixItem[]): Promise<void> => {
    setSaving(true)
    const saved = await saveFiles(which.map(({ result }) => result!))
    setSaving(false)
    if (saved) announce(which.length === 1 ? 'Photo saved' : `${which.length} photos saved`)
  }

  const openEditor = async ({ file, original, plan, use: chosen }: FixItem): Promise<void> => {
    if (!original || !plan || !chosen) return
    setOpening(true)
    setProblem(null)
    try {
      // Stored with the project, so it can't be an address that ends with this screen
      const before = await toDataUrl(await (await fetch(original)).blob())
      const imageSrc = chosen.noise ? await canvasToDataUrl(await withoutNoise(await loadPhoto(before), plan.noise)) : before
      onOpenEditor({ imageSrc, original: before, edits: editsForFix(plan, chosen) })
    } catch (error) {
      console.warn('[Fix]', error)
      setOpening(false)
      setProblem(`${file.name} could not be opened in the editor. Your photo is unchanged.`)
    }
  }

  return (
    <div className={`h-dvh flex flex-col overflow-hidden bg-zinc-950 safe-area-top safe-area-x touch-targets ${dragging ? 'ring-2 ring-inset ring-indigo-500' : ''}`}>
      <header className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800 bg-zinc-900/80 shrink-0">
        <button onClick={onBack} className="shrink-0 text-sm text-zinc-400 hover:text-zinc-200 transition-colors">
          <span aria-hidden>←</span> Back
        </button>
        <h1 className="max-sm:sr-only text-base font-semibold text-zinc-200">Fix my photo{items.length > 1 ? 's' : ''}</h1>
        <div className="flex items-center gap-2">
          {items.length > 1 && (
            <button
              onClick={() => void save(done)}
              disabled={saving || done.length === 0 || remaining > 0}
              className="px-4 py-2 text-sm bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-lg transition-colors disabled:opacity-50"
            >
              {remaining > 0 ? `Fixing, ${remaining} left` : `Save all ${done.length}`}
            </button>
          )}
          <button
            onClick={() => void save([selected])}
            disabled={saving || selected.status !== 'done'}
            className="px-5 py-2 text-sm bg-indigo-500 hover:bg-indigo-600 text-white font-medium rounded-lg transition-colors disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </header>

      <main className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 p-4">
          <div className="w-full h-full flex items-center justify-center" style={{ containerType: 'size' }}>
            <Photo item={selected} />
          </div>
        </div>

        <div className="shrink-0 px-4 pb-4 flex flex-col items-center gap-3">
          {/* Kept in place, so the photo doesn't jump when a message appears */}
          <p className="min-h-5 text-center text-sm text-zinc-300">
            {problem ?? (untouched ? 'This photo looks good already, so nothing was changed.' : selected.note)}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div role="group" aria-label="What to fix" className="flex items-center gap-2">
              <span aria-hidden className="text-sm text-zinc-400">Fix</span>
              {FIXES.map((fix) => (
                <button
                  key={fix}
                  aria-pressed={use?.[fix] ?? false}
                  disabled={!use || opening}
                  onClick={() => toggle(selected, fix)}
                  className={`px-4 py-2 text-sm rounded-full border transition-colors disabled:opacity-50 ${use?.[fix]
                    ? 'bg-indigo-500/20 border-indigo-400/60 text-indigo-200'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'}`}
                >
                  <span aria-hidden className="inline-block w-4">{use?.[fix] ? '✓' : '+'}</span> {LABELS[fix]}
                </button>
              ))}
            </div>
            <button
              onClick={() => void openEditor(selected)}
              disabled={opening || selected.status !== 'done'}
              className="px-4 py-2 text-sm text-zinc-300 hover:text-white underline underline-offset-4 disabled:opacity-50"
            >
              {opening ? 'Opening...' : 'Filters and more'}
            </button>
          </div>

          {items.length > 1 && (
            <ul aria-label="Your photos" className="flex gap-2 max-w-full overflow-x-auto p-1">
              {items.map((item) => (
                <li key={item.id} className="shrink-0">
                  <button
                    onClick={() => select(item.id)}
                    aria-current={item === selected}
                    aria-label={`${item.file.name}${item.status === 'failed' ? ', could not be fixed' : item.status === 'waiting' ? ', waiting' : ''}`}
                    className={`relative block w-14 h-14 rounded-lg overflow-hidden bg-zinc-800 ${item === selected ? 'ring-2 ring-indigo-400' : 'opacity-70 hover:opacity-100'}`}
                  >
                    {item.thumbnail && <img src={item.thumbnail} alt="" className="w-full h-full object-cover" />}
                    {item.status === 'waiting' && !item.thumbnail && <span aria-hidden className="absolute inset-0 animate-pulse bg-zinc-700" />}
                    {item.status === 'failed' && <span aria-hidden className="absolute inset-0 flex items-center justify-center text-red-300">!</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </div>
  )
}
