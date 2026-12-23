import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RetouchOp } from '../types'
import { createAiJobs, findSubject, type AiJobs } from './aiJobs'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

let jobs: AiJobs
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  jobs = createAiJobs()
  jobs.setPhoto('a')
})

describe('AI jobs', () => {
  it('applies a result and keeps its message once the photo changes to it', async () => {
    await jobs.run('upscale', async () => 'b', (result) => { jobs.setPhoto(result); return 'Done' })
    expect(jobs.getState()).toMatchObject({ running: null, outcome: { kind: 'upscale', failed: false, message: 'Done' } })
    jobs.setPhoto('c')
    expect(jobs.getState().outcome).toBeNull()
  })

  it('keeps the message when the photo change is reported later', async () => {
    await jobs.run('upscale', async () => 'b', () => 'Done')
    jobs.setPhoto('b')
    expect(jobs.getState().outcome?.message).toBe('Done')
  })

  it('ignores a second click while running', async () => {
    const first = deferred<string>()
    const run = jobs.run('style', () => first.promise, () => undefined)
    const work = vi.fn(async () => 'x')
    await jobs.run('style', work, () => undefined)
    await jobs.run('denoise', work, () => undefined)
    expect(work).not.toHaveBeenCalled()
    first.resolve('b')
    await run
    expect(jobs.getState().running).toBeNull()
  })

  it('is free again after an error, with a readable message', async () => {
    await jobs.run('denoise', async () => { throw new Error('Array buffer allocation failed') }, () => undefined)
    expect(jobs.getState()).toMatchObject({ running: null, outcome: { failed: true, message: expect.stringContaining('out of memory') } })
    const apply = vi.fn()
    await jobs.run('denoise', async () => 1, apply)
    expect(apply).toHaveBeenCalledWith(1)
  })

  it('is free again when using the result fails', async () => {
    await jobs.run('denoise', async () => 1, () => { throw new Error('Nope') })
    expect(jobs.getState()).toMatchObject({ running: null, outcome: { failed: true, message: 'Nope' } })
  })

  it('never uses a result for another photo, and frees the buttons at once', async () => {
    const work = deferred<string>()
    let signal: AbortSignal | undefined
    const apply = vi.fn()
    const run = jobs.run('background', (job) => { signal = job.signal; return work.promise }, apply)
    jobs.setPhoto('other')
    expect(signal?.aborted).toBe(true)
    expect(jobs.getState().running).toBeNull()

    // A new job is not disturbed by the old one finishing
    const next = deferred<string>()
    const nextApply = vi.fn()
    const nextRun = jobs.run('style', () => next.promise, nextApply)
    work.resolve('late')
    await run
    expect(apply).not.toHaveBeenCalled()
    expect(jobs.getState().running?.kind).toBe('style')
    next.resolve('ok')
    await nextRun
    expect(nextApply).toHaveBeenCalledWith('ok')
  })

  it('can be cancelled without an error message', async () => {
    const run = jobs.run('upscale', ({ signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    }), () => undefined)
    jobs.cancel()
    await run
    expect(jobs.getState()).toMatchObject({ running: null, outcome: null })
  })

  it('drops a crop message when another photo is opened', async () => {
    await jobs.run('smart-crop', async () => 1, () => '1 subject')
    jobs.setPhoto('other')
    expect(jobs.getState().outcome).toBeNull()
  })
})

describe('the cut-out for the open photo', () => {
  const heal = (radius: number): RetouchOp => ({ type: 'heal', points: [], dx: 0, dy: 0, radius })
  const [before, after] = [heal(1), heal(2)]
  const cutout = { original: 'baked', uses: [{ photo: 'a', baked: [before], subject: 'cut' }, { photo: 'cut', baked: [], subject: 'cut' }] }

  it('fits the versions it was made for, and says which retouching came later', () => {
    expect(findSubject(cutout, 'cut', [])).toEqual({ subject: 'cut', missing: [] })
    expect(findSubject(cutout, 'cut', [after])).toEqual({ subject: 'cut', missing: [after] })
    expect(findSubject(cutout, 'a', [before, after])).toEqual({ subject: 'cut', missing: [after] })
  })

  it('does not fit other photos, or when its retouching was undone', () => {
    expect(findSubject(cutout, 'b', [])).toBeNull()
    expect(findSubject(cutout, 'a', [])).toBeNull()
    expect(findSubject(null, 'a', [])).toBeNull()
  })
})
