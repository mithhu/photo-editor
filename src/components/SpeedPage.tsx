import { useSpeedTest } from '../hooks/useSpeedTest'
import type { SpeedTask, TaskTimes } from '../workers/speedWorker'

const REPOSITORY = 'https://github.com/mithhu/photo-editor/blob/main'
const LINK = 'underline underline-offset-2 hover:text-white'

const TASKS: { task: SpeedTask; name: string; about: string }[] = [
  { task: 'noise', name: 'Noise reduction', about: 'Compares every pixel with its 24 neighbours.' },
  { task: 'removal', name: 'Object removal', about: 'Fills a hole with the best matching pieces around it. Only the two slowest loops are in Rust.' },
  { task: 'look', name: 'Imported colour looks', about: 'Blends eight colours of a table for every pixel.' },
]

const formatMs = (ms: number): string => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`)

function Bar({ label, ms, longest, strong }: { label: string; ms: number; longest: number; strong?: boolean }): React.JSX.Element {
  return (
    <div className="grid grid-cols-[7.5rem_1fr_4rem] items-center gap-3 text-sm">
      <dt className="text-zinc-400">{label}</dt>
      <dd className="contents">
        <span aria-hidden className="h-3 rounded-full bg-zinc-800">
          <span className={`block h-full rounded-full ${strong ? 'bg-indigo-400' : 'bg-zinc-500'}`} style={{ width: `${Math.max(1, (ms / longest) * 100)}%` }} />
        </span>
        <span className="text-right tabular-nums text-zinc-200">{formatMs(ms)}</span>
      </dd>
    </div>
  )
}

function Result({ times, together }: { times: TaskTimes; together: { ms: number; workers: number } | null }): React.JSX.Element {
  const longest = Math.max(times.typescript, times.rust, together?.ms ?? 0)
  return (
    <>
      <p className="text-2xl font-semibold text-zinc-100 tabular-nums">{(times.typescript / times.rust).toFixed(1)}× <span className="text-base font-normal text-zinc-400">as fast</span></p>
      <dl className="mt-3 space-y-2">
        <Bar label="TypeScript" ms={times.typescript} longest={longest} />
        <Bar label="Rust" ms={times.rust} longest={longest} strong />
        {together && together.workers > 1 && <Bar label={`Rust, ${together.workers} workers`} ms={together.ms} longest={longest} strong />}
      </dl>
      <p className="mt-3 text-xs text-zinc-400">
        {times.difference === 0
          ? 'Both give exactly the same picture.'
          : `Both give the same picture: no colour value differs by more than ${times.difference} of 255.`}
      </p>
    </>
  )
}

/** Runs both versions of the slow work on the visitor's own device. Open it with #speed. */
export function SpeedPage(): React.JSX.Element {
  const { running, current, times, together, size, problem, start } = useSpeedTest()
  const started = running || Object.keys(times).length > 0
  const button = 'px-5 py-3 text-sm font-medium rounded-lg transition-colors'

  return (
    <main className="min-h-dvh max-w-2xl mx-auto px-6 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))] touch-targets">
      <a href="#" className="text-sm text-zinc-400 hover:text-zinc-200"><span aria-hidden>←</span> Back to PhotosAI</a>
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-zinc-100">How fast is it on your device?</h1>
      <p className="mt-3 text-zinc-300">
        PhotosAI edits photos on your own device. Three of its slowest steps are written in Rust. This page runs them
        and the TypeScript versions they replaced, here in your browser, and shows both times.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={() => start()} disabled={running} className={`${button} bg-indigo-500 hover:bg-indigo-600 text-white disabled:opacity-50`}>
          {running ? 'Running...' : started ? 'Run again' : 'Run the test'}
        </button>
        <label className={`${button} relative bg-zinc-800 border border-zinc-700 text-zinc-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-300 ${running ? 'opacity-50' : 'hover:bg-zinc-700 cursor-pointer'}`}>
          Use my own photo
          <input
            type="file"
            accept="image/*"
            disabled={running}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) start(file)
            }}
          />
        </label>
      </div>
      <p className="mt-3 text-xs text-zinc-400">
        {size ? `Tested on ${size.width} × ${size.height} pixels.` : 'Uses a generated picture of 12 megapixels. Takes from 10 seconds to a minute.'}
      </p>
      {problem && <p role="alert" className="mt-4 text-sm text-red-300">{problem}</p>}

      <div className="mt-8 space-y-4">
        {TASKS.map(({ task, name, about }) => {
          const result = times[task]
          return (
            <section key={task} aria-label={name} className="p-5 rounded-xl bg-zinc-900 border border-zinc-800">
              <h2 className="font-semibold text-zinc-200">{name}</h2>
              <p className="mb-3 text-sm text-zinc-400">{about}</p>
              {result
                ? <Result times={result} together={task === 'noise' ? together : null} />
                : current === task && <p className="text-sm text-indigo-300 motion-safe:animate-pulse">Timing both versions...</p>}
            </section>
          )
        })}
      </div>

      <section className="mt-10 text-sm text-zinc-300 space-y-3">
        <h2 className="text-base font-semibold text-zinc-200">Why not all of it?</h2>
        <p>
          Most colour sliders run on the graphics card, where Rust would not help. A plain rewrite of the noise
          reduction was only a little faster. Most of its gain comes from working on four numbers at once.
        </p>
        <p>
          <a className={LINK} href={`${REPOSITORY}/docs/PERFORMANCE.md`} target="_blank" rel="noopener noreferrer">How it was measured</a>
          {' · '}
          <a className={LINK} href={`${REPOSITORY}/engine/src`} target="_blank" rel="noopener noreferrer">The Rust code</a>
        </p>
      </section>
    </main>
  )
}
