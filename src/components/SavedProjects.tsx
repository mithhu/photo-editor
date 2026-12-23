import type { SavedProject } from '../state/projectStore'
import { MAX_SAVED_PROJECTS } from '../state/projectStore'

interface SavedProjectsProps {
  /** Newest first */
  projects: SavedProject[]
  onRestore: (id: string) => void
  onDiscard: (id: string) => void
}

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function Thumbnail({ src, className }: { src: string | null; className: string }): React.JSX.Element {
  return src
    ? <img src={src} alt="" className={`${className} object-contain rounded bg-zinc-900`} />
    : <div aria-hidden className={`${className} rounded bg-zinc-900 flex items-center justify-center text-zinc-600`}>🖼</div>
}

/** Work left over from earlier visits and closed tabs */
export function SavedProjects({ projects: [newest, ...others], onRestore, onDiscard }: SavedProjectsProps): React.JSX.Element | null {
  if (!newest) return null
  const time = ({ savedAt }: SavedProject): string => (savedAt ? timeFormat.format(savedAt) : 'an earlier visit')
  return (
    <section aria-label="Unsaved projects" className="mb-4 w-full max-w-md p-4 bg-zinc-800 border border-zinc-700 rounded-xl">
      <div className="flex items-center gap-4">
        <Thumbnail src={newest.thumbnail} className="w-16 h-16 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-zinc-300 text-sm">You have an unsaved project</p>
          <p className="text-zinc-400 text-xs mb-2">{time(newest)}</p>
          <div className="flex gap-2">
            <button onClick={() => onRestore(newest.id)} className="px-4 py-2 bg-indigo-500 text-white rounded-lg text-sm font-medium">Restore</button>
            <button onClick={() => onDiscard(newest.id)} className="px-4 py-2 bg-zinc-700 text-zinc-300 rounded-lg text-sm">Discard</button>
          </div>
        </div>
      </div>
      {others.length > 0 && (
        <div className="mt-4 pt-3 border-t border-zinc-700">
          <h2 className="text-xs text-zinc-400 mb-2">Older projects (the last {MAX_SAVED_PROJECTS} are kept)</h2>
          <ul className="space-y-2">
            {others.map((project) => (
              <li key={project.id} className="flex items-center gap-3">
                <Thumbnail src={project.thumbnail} className="w-9 h-9 shrink-0" />
                <span className="flex-1 min-w-0 truncate text-xs text-zinc-300">{time(project)}</span>
                <button onClick={() => onRestore(project.id)} aria-label={`Restore the project from ${time(project)}`} className="px-3 py-2 text-xs text-indigo-400 hover:text-indigo-300">Restore</button>
                <button onClick={() => onDiscard(project.id)} aria-label={`Discard the project from ${time(project)}`} className="px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200">Discard</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
